/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type ChildProcessByStdio, execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import path from "node:path";
import type { Readable } from "node:stream";
import { fileURLToPath } from "node:url";

import "@noldova/context.core";
import { Assert } from "@noldova/context.testing";

export class MainProcessText {
  public output: string = String.empty;
  public errors: string = String.empty;
}

export class StartedMainProcess {
  public static readonly SAMPLE_SKIPPED: string = "No sample on a GitHub-hosted runner: reading Electron's symbols there takes 25 to over 40 seconds.";
  private static readonly STALL_LIMIT_MILLISECONDS: number = 15_000;
  private static readonly SAMPLE_SECONDS: string = "1";
  private static readonly RUNNER_ENVIRONMENT: string = "RUNNER_ENVIRONMENT";
  private static readonly HOSTED_RUNNER: string = "github-hosted";
  private static readonly SAMPLE_FOLDER_PREFIX: string = "electron-stall-";
  private static readonly SAMPLE_FILE: string = "sample.txt";
  private static readonly OUTPUT_LIMIT_BYTES: number = 64 * 1024 * 1024;
  private static readonly CALL_GRAPH_LINES: number = 200;
  private static readonly CALL_GRAPH_START: string = "Call graph:";
  private static readonly CALL_GRAPH_END: RegExp = /^(Total number in stack|Binary Images:)/u;

  public readonly process: ChildProcessByStdio<null, Readable, Readable>;
  public readonly text: MainProcessText;
  public readonly ended: Promise<unknown>;
  public readonly errorsEnded: Promise<unknown>;
  public readonly exited: Promise<unknown>;
  private readonly app: string;
  private readonly closed: Promise<unknown>;

  public constructor(child: ChildProcessByStdio<null, Readable, Readable>, text: MainProcessText, ended: Promise<unknown>, errorsEnded: Promise<unknown>, exited: Promise<unknown>, app: string) {
    this.process = child;
    this.app = app;
    this.text = text;
    this.ended = ended;
    this.errorsEnded = errorsEnded;
    this.exited = exited;
    this.closed = once(child, "close");
  }

  public async waitForErrorsAsync(text: string, limit: number, name: string): Promise<void> {
    let isExited = false;
    const printed = Promise.withResolvers<boolean>();
    const timer = setTimeout(() => printed.resolve(false), limit);
    try {
      this.process.stderr.on("data", () => {
        if (this.text.errors.includes(text))
          printed.resolve(true);
      });
      void this.exited.then(() => {
        isExited = true;
      });
      void this.closed.then(() => {
        isExited = true;
        printed.resolve(this.text.errors.includes(text));
      });
      if (this.text.errors.includes(text))
        printed.resolve(true);
      if (!await printed.promise) {
        const stall = await this.readStallAsync(isExited);
        Assert.fail(`${name} did not print "${text}" within ${String(limit / 1000)} seconds: ${isExited ? this.exitText() : "it still ran"}. ${this.text.errors}${stall}`);
      }
    }
    finally {
      clearTimeout(timer);
    }
  }

  private exitText(): string {
    const signal = this.process.signalCode;
    return Object.isNull(signal) ? `it exited with code ${String(this.process.exitCode)}` : `it exited on ${signal}`;
  }

  public async endAsync(limit: number, name: string): Promise<unknown> {
    let isExited = false;
    let isEnded = false;
    let isErrorsEnded = false;
    const deadline = Promise.withResolvers<boolean>();
    const timer = setTimeout(() => deadline.resolve(false), limit);
    try {
      const exited = this.exited.then(t => {
        isExited = true;
        return t;
      });
      const ended = this.ended.then(() => {
        isEnded = true;
      });
      void this.errorsEnded.then(() => {
        isErrorsEnded = true;
      });
      if (!await Promise.race([Promise.all([exited, ended]).then(() => true), deadline.promise])) {
        const stall = await this.readStallAsync(isExited);
        Assert.fail(`${name} did not end within ${String(limit / 1000)} seconds: ${isExited ? "it exited" : "it still ran"}, its output pipe was ${isEnded ? "closed" : "still open"}, and its error pipe was ${isErrorsEnded ? "closed" : "still open"}. ${this.text.errors}${stall}`);
      }
      return await exited;
    }
    finally {
      clearTimeout(timer);
    }
  }

  private static runAsync(file: string, commandArguments: readonly string[]): Promise<string> {
    return new Promise(resolve => {
      execFile(file, commandArguments, { encoding: "utf8", timeout: StartedMainProcess.STALL_LIMIT_MILLISECONDS, killSignal: "SIGKILL", maxBuffer: StartedMainProcess.OUTPUT_LIMIT_BYTES }, (error, stdout, stderr) =>
        resolve(Object.isNull(error) ? stdout : `${String(error)}\n${stderr}`));
    });
  }

  private static callGraph(report: string): string {
    const lines = report.split("\n");
    const start = lines.findIndex(t => t.startsWith(StartedMainProcess.CALL_GRAPH_START));
    const from = lines.slice(Math.max(0, start));
    const end = from.findIndex(t => StartedMainProcess.CALL_GRAPH_END.test(t));
    return from.slice(0, end < 0 ? from.length : end).slice(0, StartedMainProcess.CALL_GRAPH_LINES).join("\n");
  }

  public static get isHosted(): boolean {
    return process.env[StartedMainProcess.RUNNER_ENVIRONMENT] === StartedMainProcess.HOSTED_RUNNER;
  }

  private static async sampleAsync(pid: number): Promise<string> {
    const folder = await mkdtemp(path.join(tmpdir(), StartedMainProcess.SAMPLE_FOLDER_PREFIX));
    try {
      const file = path.join(folder, StartedMainProcess.SAMPLE_FILE);
      const ran = await StartedMainProcess.runAsync("/usr/bin/sample", [String(pid), StartedMainProcess.SAMPLE_SECONDS, "-mayDie", "-file", file]);
      return existsSync(file) ? await readFile(file, "utf8") : ran;
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  private async readStallAsync(isExited: boolean): Promise<string> {
    const pid = this.process.pid;
    if (process.platform !== "darwin" || Object.isUndefined(pid))
      return String.empty;
    const [listing, report] = await Promise.all([
      StartedMainProcess.runAsync("/bin/ps", ["-axww", "-o", "pid,ppid,etime,stat,%cpu,command"]),
      isExited || StartedMainProcess.isHosted ? Promise.resolve(null) : StartedMainProcess.sampleAsync(pid)
    ]);
    const rows = listing.split("\n").filter((t, i) => i === 0 || t.includes(this.app));
    const sampled = !isExited && StartedMainProcess.isHosted ? `\n${StartedMainProcess.SAMPLE_SKIPPED}`
      : Object.isNull(report) ? String.empty : `\nsample of ${String(pid)} at the limit:\n${StartedMainProcess.callGraph(report)}`;
    return `\nElectron's processes at the limit, the main one ${String(pid)}:\n${rows.join("\n")}${sampled}`;
  }
}

export class ElectronMainFixture {
  private static readonly BINARY_MISSING: string = "Electron's binary is not installed; run npm run build to install it.";

  public static start(fixture: string, launchArguments: readonly string[], environment: NodeJS.ProcessEnv = { ...process.env }): StartedMainProcess {
    return ElectronMainFixture.startFile(fileURLToPath(new URL(`./${fixture}`, import.meta.url)), launchArguments, environment);
  }

  public static startFile(main: string, launchArguments: readonly string[], environment: NodeJS.ProcessEnv = { ...process.env }): StartedMainProcess {
    const electron = ElectronMainFixture.findElectron();
    const app = process.platform === "darwin" ? path.dirname(path.dirname(path.dirname(electron))) : path.dirname(electron);
    const mainEnvironment = { ...environment };
    delete mainEnvironment["ELECTRON_RUN_AS_NODE"];
    const mainProcess = spawn(electron, [main, ...launchArguments], { stdio: ["ignore", "pipe", "pipe"], env: mainEnvironment });
    const text = new MainProcessText();
    mainProcess.stdout.setEncoding("utf8").on("data", (chunk: string) => text.output += chunk);
    mainProcess.stderr.setEncoding("utf8").on("data", (chunk: string) => text.errors += chunk);
    return new StartedMainProcess(mainProcess, text, once(mainProcess.stdout, "end"), once(mainProcess.stderr, "end"), once(mainProcess, "exit").then(([code]: unknown[]) => code), app);
  }

  public static isRunning(processId: number): boolean {
    try {
      process.kill(processId, 0);
      return true;
    }
    catch {
      return false;
    }
  }

  public static findElectron(): string {
    const require = createRequire(import.meta.url);
    const directory = path.dirname(require.resolve("electron/package.json"));
    const pathFile = path.join(directory, "path.txt");
    if (!existsSync(pathFile) || !existsSync(path.join(directory, "dist", readFileSync(pathFile, "utf8"))))
      Assert.fail(ElectronMainFixture.BINARY_MISSING);
    return String(require("electron"));
  }
}
