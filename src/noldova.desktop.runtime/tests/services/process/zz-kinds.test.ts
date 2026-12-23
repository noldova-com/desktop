/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import path from "node:path";
import * as pty from "node-pty";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { PseudoTerminalRequest, WindowsProcessApi } from "@noldova/desktop.runtime";

import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";
import { ProcessSupervisorFixture } from "../../fixtures/process-supervisor.fixture.js";
import { SettingsFixture } from "../../fixtures/settings.fixture.js";
import { WaitFixture } from "../../fixtures/wait.fixture.js";

interface ISeen {
  readonly key: string;
  readonly processId: number;
  readonly parentId: number;
  readonly host: number | null;
  readonly subsystem: number | null;
  readonly image: string;
}

@TestClass
export class KindProbeTests {
  private readonly api: WindowsProcessApi = WindowsProcessApi.create();

  @TestMethod
  @PlatformFixture.windowsOnly()
  public async everyProcess(): Promise<void> {
    const listed = this.api.listProcesses();
    const seen = this.list();
    const counts = new Map<string, number>();
    for (const item of seen)
      counts.set(String(item.subsystem), (counts.get(String(item.subsystem)) ?? 0) + 1);
    const child = spawn(process.execPath, ["-e", "setInterval(() => undefined, 1000)"], { stdio: "ignore" });
    const handle = this.api.openProcess(Number(child.pid), 0x1000);
    Assert.isTrue(typeof handle === "bigint");
    const running = this.api.readSubsystem(BigInt(handle));
    child.kill();
    await once(child, "exit");
    const ended = this.api.readSubsystem(BigInt(handle));
    this.api.closeHandle(BigInt(handle));
    process.stderr.write([
      `PROBE ${process.arch}: ${listed.length} processes, ${seen.length} opened; subsystems ${JSON.stringify(Object.fromEntries(counts))}`,
      `PROBE unknown: ${seen.filter(t => t.subsystem !== 2 && t.subsystem !== 3).map(t => `${path.win32.basename(t.image) || t.processId}=${t.subsystem}`).join(", ").slice(0, 900)}`,
      `PROBE an own console program: running ${running}, once ended ${ended}`, ""].join("\n"));
  }

  @TestMethod
  @PlatformFixture.windowsOnly()
  @TestData("charmap", "start \"\" charmap", 1)
  @TestData("32-bit charmap", "start \"\" %SystemRoot%\\SysWOW64\\charmap.exe", 1)
  @TestData("notepad", "start \"\" notepad", 1)
  @TestData("start cmd window", "start \"\" cmd /d /q /k", 1)
  @TestData("start cmd minimized", "start \"\" /min cmd /d /q /k", 1)
  @TestData("start 32-bit cmd window", "start \"\" %SystemRoot%\\SysWOW64\\cmd.exe /d /q /k", 1)
  @TestData("start node window", "start \"\" \"%NODE%\" -e \"setInterval(() => process.uptime() > 30 && process.exit(), 1000)\"", 1)
  @TestData("node in the terminal", "\"%NODE%\" -e \"setInterval(() => process.uptime() > 30 && process.exit(), 1000)\"", 1)
  @TestData("node in the background", "start \"\" /b \"%NODE%\" -e \"setInterval(() => process.uptime() > 30 && process.exit(), 1000)\"", 1)
  @TestData("node in the background, busy", "start \"\" /b \"%NODE%\" -e \"setInterval(() => process.uptime() > 30 && process.exit(), 1000)\"", 2)
  @TestData("start cmd window, busy", "start \"\" cmd /d /q /k", 2)
  @TestData("hidden powershell", "powershell -NoProfile -Command \"Start-Process cmd -ArgumentList '/d','/q','/k' -WindowStyle Hidden; Start-Sleep 2\"", 1)
  public async kinds(name: string, command: string, load: number): Promise<void> {
    const cmd = path.join(ProcessSupervisorFixture.SYSTEM_ROOT, "System32", "cmd.exe");
    const environment = Object.fromEntries(Object.entries(process.env).filter((u): u is [string, string] => u[1] !== undefined));
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const busy = load === 1 ? [] : Array.from({ length: 16 }, () => spawn(process.execPath, ["-e", "for (;;) ;"], { stdio: "ignore" }));
    const terminal = await ProcessSupervisorFixture.create(settings).startPseudoTerminalAsync(ProcessSupervisorFixture.MODULE,
      new PseudoTerminalRequest(pty, cmd, [], folder.path, 80, 24, environment, { commandLine: "/d /q /k" }));
    let text = "";
    terminal.onOutput(t => {
      text += t;
      if (t.includes("\u001b[c") && !terminal.hasExited)
        terminal.write("\u001b[?1;2c");
    });
    const states = new Map<string, string[]>();
    const items = new Map<string, ISeen>();
    try {
      await WaitFixture.untilAsync(() => text.includes(">"), 10_000);
      const before = new Set(this.list().map(t => t.key));
      const began = performance.now();
      terminal.write(`${command.replaceAll("%NODE%", process.execPath)}\r`);
      let reads = 0;
      while (performance.now() - began < 5_000) {
        reads++;
        for (const item of this.list().filter(t => !before.has(t.key))) {
          const host = item.host === null ? "none" : item.host === item.parentId ? "parent" : item.host === [...this.hostOf(terminal.processId)][0] ? "terminal" : "own";
          const state = `${item.subsystem}/${host}`;
          const known = states.get(item.key) ?? [];
          if (!known.at(-1)?.startsWith(`${state} `))
            known.push(`${state} at ${Math.round(performance.now() - began)}`);
          states.set(item.key, known);
          items.set(item.key, item);
        }
        await new Promise(resolve => setImmediate(resolve));
      }
      process.stderr.write([...states].map(([key, known]) =>
        `PROBE [${name}] ${path.win32.basename(items.get(key)?.image ?? "")} ${items.get(key)?.parentId === terminal.processId ? "child" : "other"}: ${known.join(" -> ")} ms`).join("\n") + `\nPROBE [${name}] ${reads} reads\n`);
    }
    finally {
      await terminal.stopAsync();
      for (const child of busy)
        child.kill();
      const left = new Set(this.list().map(t => t.key));
      for (const [key, item] of items)
        if (left.has(key) && /charmap|notepad|\\cmd\.exe|node\.exe/iu.test(item.image))
          process.kill(item.processId);
    }
    Assert.isTrue(existsSync(cmd));
  }

  private *hostOf(processId: number): Generator<number | null> {
    const handle = this.api.openProcess(processId, 0x1000);
    if (typeof handle === "number")
      return;
    try {
      yield this.api.readConsoleHost(handle);
    }
    finally {
      this.api.closeHandle(handle);
    }
  }

  private list(): readonly ISeen[] {
    return this.api.listProcesses().flatMap(([processId, parentId]) => {
      const handle = this.api.openProcess(processId, 0x1000);
      if (typeof handle === "number")
        return [];
      try {
        return [{ key: `${processId} ${this.api.readCreationTime(handle)}`, processId, parentId, host: this.api.readConsoleHost(handle), subsystem: this.api.readSubsystem(handle),
          image: this.api.readImagePath(handle) ?? "" }];
      }
      finally {
        this.api.closeHandle(handle);
      }
    });
  }
}
