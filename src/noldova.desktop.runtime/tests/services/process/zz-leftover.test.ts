/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { spawn } from "node:child_process";
import { mkdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import * as pty from "node-pty";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { PseudoTerminalRequest } from "@noldova/desktop.runtime";

import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";
import { ProcessSupervisorFixture } from "../../fixtures/process-supervisor.fixture.js";
import { ProgramFixture } from "../../fixtures/program.fixture.js";
import { SettingsFixture } from "../../fixtures/settings.fixture.js";
import { WaitFixture } from "../../fixtures/wait.fixture.js";

@TestClass
export class LeftoverProbeTests {
  @TestMethod
  @PlatformFixture.windowsOnly()
  @TestData(false, 1)
  @TestData(false, 1)
  @TestData(false, 1)
  @TestData(false, 1)
  public async probes(isReady: boolean, load: number): Promise<void> {
    const cmd = path.join(ProcessSupervisorFixture.SYSTEM_ROOT, "System32", "cmd.exe");
    const environment = Object.fromEntries(Object.entries(process.env).filter((u): u is [string, string] => u[1] !== undefined));
    const busy = Array.from({ length: os.availableParallelism() * load }, () => spawn(process.execPath, ["-e", "for (;;) ;"], { stdio: "ignore" }));
    const began = performance.now();
    let rounds = 0;
    let slowest = 0;
    let longest = 0;
    let leftovers = 0;
    try {
      for (; performance.now() - began < 26_000; rounds++) {
        const delay = [0, 10, 20, 30, 40, 60][rounds % 6];
        await using settings = await SettingsFixture.createAsync();
        await using folder = await TemporaryFolderFixture.createAsync();
        const inner = path.join(folder.path, "50% & \u0219i");
        await mkdir(path.join(inner, "deep"), { recursive: true });
        const terminal = await ProcessSupervisorFixture.create(settings).startPseudoTerminalAsync(ProcessSupervisorFixture.MODULE,
          new PseudoTerminalRequest(pty, cmd, [], inner, 80, 24, environment, { commandLine: "/d /q /k" }));
        let text = "";
        terminal.onOutput(t => {
          text += t;
          if (t.includes("\u001b[c") && !terminal.hasExited)
            terminal.write("\u001b[?1;2c");
        });
        await WaitFixture.untilAsync(() => text.includes(">"), 10_000);
        terminal.write(`"${cmd}" /d /q /k cd deep\r`);
        await WaitFixture.untilAsync(() => text.includes("deep>"), 10_000);
        terminal.write(`"${process.execPath}" "${ProgramFixture.file}" wait\r`);
        if (isReady)
          await WaitFixture.untilAsync(() => text.includes("ready"), 10_000);
        else
          await new Promise(resolve => setTimeout(resolve, delay));
        const stopping = performance.now();
        await terminal.stopAsync();
        const stopped = performance.now();
        let error = "";
        while (performance.now() - stopped < 3_000)
          try {
            await rm(inner, { recursive: true, force: true });
            break;
          }
          catch (e) {
            error = String(e).slice(0, 60);
            await new Promise(resolve => setTimeout(resolve, 20));
          }
        const stop = Math.round(stopped - stopping);
        const held = Math.round(performance.now() - stopped);
        slowest = Math.max(slowest, stop);
        longest = Math.max(longest, held);
        if (held > 1_000)
          leftovers++;
        if (stop > 700 || held > 100)
          process.stderr.write(`PROBE odd: ready ${isReady} load ${load} delay ${delay}: stop ${stop} ms, folder held ${held} ms ${error}; printed ${JSON.stringify(text.slice(-160))}\n`);
      }
    }
    finally {
      for (const child of busy)
        child.kill();
    }
    process.stderr.write(`PROBE sum: ready ${isReady} load ${load}: ${rounds} rounds, slowest stop ${slowest} ms, longest held ${longest} ms, ${leftovers} left running\n`);
    Assert.isTrue(rounds > 0);
  }
}
