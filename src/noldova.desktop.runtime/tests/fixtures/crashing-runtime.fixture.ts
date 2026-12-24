/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type ChildProcessByStdio, spawn } from "node:child_process";
import { once } from "node:events";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Readable, Writable } from "node:stream";
import { fileURLToPath } from "node:url";
import * as pty from "node-pty";

import "@noldova/context.core";
import { DataDirectory, OwnershipLock, ProcessSettings, ProcessSupervisor, PseudoTerminalRequest, ShellDatabase, ShellMigrations } from "@noldova/desktop.runtime";

import { ProcessSupervisorFixture } from "./process-supervisor.fixture.js";
import { ProgramFixture } from "./program.fixture.js";
import { WaitFixture } from "./wait.fixture.js";

export class CrashingRuntimeFixture implements AsyncDisposable {
  public static readonly COMMAND_PROMPT: string = path.join(ProcessSupervisorFixture.SYSTEM_ROOT, "System32", "cmd.exe");
  private static readonly DEVICE_QUERY: string = "\u001b[c";
  private static readonly DEVICE_ANSWER: string = "\u001b[?1;2c";
  private static readonly SEEN_MILLISECONDS: number = 20;

  private readonly child: ChildProcessByStdio<Writable, Readable, null>;
  private readonly root: string;
  public readonly shell: number;

  private constructor(child: ChildProcessByStdio<Writable, Readable, null>, root: string, shell: number) {
    this.child = child;
    this.root = root;
    this.shell = shell;
  }

  public static async startAsync(root: string): Promise<CrashingRuntimeFixture> {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), root], { stdio: ["pipe", "pipe", "inherit"], windowsHide: true });
    child.stdout.setEncoding("utf8");
    const shell = Number(await Promise.race([
      once(child.stdout, "data").then(t => String(t[0]).trim()),
      once(child, "close").then(t => `exited with ${String(t[0])}`)
    ]));
    return new CrashingRuntimeFixture(child, root, shell);
  }

  public static async runAsync(root: string): Promise<void> {
    const lock = OwnershipLock.acquire(new DataDirectory(root));
    const database = await ShellDatabase.openAsync(lock, ShellMigrations.all);
    const limits = ProcessSupervisorFixture.LIMITS;
    const processes = ProcessSupervisor.create(database, process.platform, process.env, process.stderr,
      new ProcessSettings(limits.graceMilliseconds, limits.endMilliseconds, CrashingRuntimeFixture.SEEN_MILLISECONDS));
    const environment = Object.fromEntries(Object.entries(process.env).filter((t): t is [string, string] => !Object.isUndefined(t[1])));
    const terminal = await processes.startPseudoTerminalAsync(ProcessSupervisorFixture.MODULE,
      new PseudoTerminalRequest(pty, CrashingRuntimeFixture.COMMAND_PROMPT, [], root, 80, 24, environment, { commandLine: "/d /q /k" }));
    terminal.onOutput(t => {
      if (t.includes(CrashingRuntimeFixture.DEVICE_QUERY))
        terminal.write(CrashingRuntimeFixture.DEVICE_ANSWER);
    });
    await WaitFixture.untilAsync(async () => await terminal.readCommandPromptFolderAsync() === root, ProgramFixture.LAUNCH_MILLISECONDS);
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (line: string) => terminal.write(line));
    process.stdout.write(`${terminal.processId}\n`);
  }

  public type(line: string): void {
    this.child.stdin.write(`${line}\r`);
  }

  public async hasSeenAsync(time: number): Promise<boolean> {
    using database = new DatabaseSync(new DataDirectory(this.root).shellDatabase, { readOnly: true });
    return await WaitFixture.untilAsync(() => Number(database.prepare("SELECT max(seen) AS seen FROM owned_processes").get()?.["seen"]) > time, ProgramFixture.LAUNCH_MILLISECONDS);
  }

  public async crashAsync(): Promise<void> {
    const exited = once(this.child, "exit");
    this.child.kill("SIGKILL");
    await exited;
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    if (Object.isNull(this.child.exitCode) && Object.isNull(this.child.signalCode))
      await this.crashAsync();
  }
}

if (import.meta.main)
  await CrashingRuntimeFixture.runAsync(process.argv[2] ?? String.empty);
