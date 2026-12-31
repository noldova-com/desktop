/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import childProcess from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { syncBuiltinESMExports } from "node:module";
import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import type { IPseudoTerminalLibrary } from "../../../src/interfaces/i-pseudo-terminal-library.js";
import { TerminalLauncher } from "../../../src/services/process/terminal-launcher.js";
import { Resources } from "../../../src/resources.js";
import { NativeAddon } from "../../../src/services/native/native-addon.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";
import { ProgramFixture } from "../../fixtures/program.fixture.js";
import { PseudoTerminalHandleFixture } from "../../fixtures/pseudo-terminal-handle.fixture.js";

@TestClass
export class TerminalLauncherTests {
  @TestMethod
  @PlatformFixture.macOnly()
  public async releasesTheGateAndRunsTheProgramWhenTheParentDoesNotReleaseItAsync(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const gate = path.join(folder.path, "gate");
    fs.mkdirSync(gate);
    const helper = NativeAddon.locate(Resources.terminalStartProgram);
    const result = childProcess.spawnSync(helper, [String(process.pid), gate, "10", "/usr/bin/printf", "ready"],
      { encoding: "utf8", timeout: ProgramFixture.LAUNCH_MILLISECONDS });

    Assert.areEqual(0, result.status);
    Assert.areEqual("ready", result.stdout);
    Assert.isFalse(fs.existsSync(gate));
  }

  @TestMethod
  @PlatformFixture.macOnly()
  public async leavesTheGateAndExitsWithoutRunningTheProgramForAnotherParentAsync(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const gate = path.join(folder.path, "gate");
    fs.mkdirSync(gate);
    const helper = NativeAddon.locate(Resources.terminalStartProgram);
    const result = childProcess.spawnSync(helper, [String(process.ppid), gate, "10", "/usr/bin/printf", "unexpected"],
      { encoding: "utf8", timeout: ProgramFixture.LAUNCH_MILLISECONDS });

    Assert.areEqual(1, result.status);
    Assert.areEqual(String.empty, result.stdout);
    Assert.isTrue(fs.existsSync(gate));
  }

  @TestMethod
  public startsDirectlyIfTheHelperIsMissingOrCannotStartAndReportsAnExpiredWait(): void {
    const calls: string[] = [];
    const removed: string[] = [];
    const reports: string[] = [];
    const handle = new PseudoTerminalHandleFixture();
    const options = { name: "xterm", cols: 80, rows: 24, cwd: "/work", env: { A: "a" }, useConptyDll: true, conptyInheritCursor: false };
    let missing = true;
    let refused = true;
    const library: IPseudoTerminalLibrary = {
      spawn(file, args, given) {
        Assert.isTrue(given === options);
        const direct = file === "/program";
        calls.push(direct ? "direct" : "helper");
        if (direct)
          Assert.isTrue(args === "line" || JSON.stringify(args) === '["one","two words"]');
        else {
          Assert.areEqual(JSON.stringify([String(process.pid), "gate", "500", "/program", "one", "two words"]), JSON.stringify(args));
          if (refused)
            throw new Error("Unavailable");
        }
        return handle;
      }
    };
    const access = mock.method(fs, "accessSync", () => {
      if (missing)
        throw new Error("Missing");
    });
    const stat = mock.method(fs, "statSync", () => ({ ino: 1n, ctimeNs: 2n }));
    let checks = 0;
    const probe = mock.method(childProcess, "spawnSync", () => ({ status: ++checks === 1 ? null : Resources.terminalStartCheckExit }));
    const create = mock.method(fs, "mkdtempSync", () => "gate");
    const remove = mock.method(fs, "rmdirSync", (folder: string) => {
      removed.push(folder);
      if (!refused)
        throw new Error("Already removed");
    });
    syncBuiltinESMExports();
    try {
      const start = (platform: string, args: string[] | string = ["one", "two words"]) =>
        TerminalLauncher.spawn(library, "/program", args, options, platform, text => reports.push(text));
      start("linux");
      start("win32", "line");
      start("darwin", "line");
      start("darwin");
      missing = false;
      start("darwin");
      start("darwin");
      refused = false;
      const terminal = start("darwin");
      Assert.areEqual("gate", removed.join());
      TerminalLauncher.keepOutputUntilExit(terminal, "darwin", Promise.resolve());
      TerminalLauncher.keepOutputUntilExit(terminal, "darwin", Promise.resolve());

      Assert.areEqual(2, checks);
      Assert.areEqual("direct,direct,direct,direct,direct,helper,direct,helper", calls.join());
      Assert.areEqual("gate,gate", removed.join());
      Assert.areEqual([Resources.terminalStartUnavailable, Resources.terminalStartUnavailable,
        Resources.terminalStartUnavailable, Resources.terminalStartExpired].join(), reports.join());
    }
    finally {
      probe.mock.restore();
      stat.mock.restore();
      access.mock.restore();
      create.mock.restore();
      remove.mock.restore();
      syncBuiltinESMExports();
    }
  }

  @TestMethod
  public async keepsOnlyTheMacTerminalOpenUntilExitAndLeavesUnavailableDevicesAlone(): Promise<void> {
    const handle = new PseudoTerminalHandleFixture();
    const exit = Promise.withResolvers<void>();
    const opened: string[] = [];
    const closed: number[] = [];
    const open = mock.method(fs, "openSync", (file: string) => {
      opened.push(file);
      if (file === "/dev/ttys002")
        throw new Error("The terminal has gone.");
      return 87;
    });
    const close = mock.method(fs, "close", (descriptor: number, done: () => void) => {
      closed.push(descriptor);
      done();
    });
    syncBuiltinESMExports();
    try {
      TerminalLauncher.keepOutputUntilExit(handle, "darwin", exit.promise);
      for (const device of [false, "/dev/ttys001/other", "/dev/ttys002", "/dev/ttys001"]) {
        Object.assign(handle, { _pty: device });
        TerminalLauncher.keepOutputUntilExit(handle, "linux", exit.promise);
        TerminalLauncher.keepOutputUntilExit(handle, "darwin", exit.promise);
      }
      Assert.areEqual("/dev/ttys002,/dev/ttys001", opened.join(","));
      Assert.areEqual(0, closed.length);
      exit.resolve();
      await exit.promise;
      Assert.areEqual("87", closed.join(","));
    }
    finally {
      open.mock.restore();
      close.mock.restore();
      syncBuiltinESMExports();
    }
  }
}
