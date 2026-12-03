/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { spawn } from "node:child_process";
import { once } from "node:events";
import { realpathSync } from "node:fs";
import { copyFile, readdir, rm } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { FolderCreation } from "../../../src/services/files/folder-creation.js";
import { UninstallWatch } from "../../../src/services/packaging/uninstall-watch.js";
import { ProcessRunner } from "../../../src/services/processes/process-runner.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";

@TestClass
export class UninstallWatchTests {
  @TestMethod
  @PlatformFixture.windowsOnly()
  public async namesAProcessThatRunsFromTheFolderEvenWhenStoppedAtOnce(): Promise<void> {
    const folder = realpathSync.native(await FolderCreation.createTemporaryAsync("uninstall-watch-test-"));
    try {
      const program = path.join(folder, "Sample.exe");
      await copyFile(path.join(process.env["SystemRoot"] ?? "C:\\Windows", "System32", "PING.EXE"), program);
      const held = spawn(program, ["-n", "60", "127.0.0.1"], { stdio: "ignore", windowsHide: true });
      await once(held, "spawn");
      try {
        const watched = await UninstallWatch.start(new ProcessRunner(), folder, process.env, folder, program).stopAsync();

        Assert.isTrue(watched.startsWith("What the watch saw, in UTC, from its start to the uninstaller's end:\n"), watched);
        Assert.isTrue(new RegExp(`\\n\\d{2}:\\d{2}:\\d{2}\\.\\d{3}: process ${String(held.pid)} runs `).test(watched), watched);
        Assert.isTrue(watched.includes(`process ${String(held.pid)} runs ${program} as `), watched);
        Assert.isFalse((await readdir(folder)).some(t => t.startsWith("uninstall-watch-")));
      }
      finally {
        const exited = Object.isNull(held.exitCode) ? once(held, "exit") : Promise.resolve();
        held.kill();
        await exited;
      }
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }
}
