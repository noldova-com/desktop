/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type ChildProcessByStdio, spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, readFileSync } from "node:fs";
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
  public readonly process: ChildProcessByStdio<null, Readable, Readable>;
  public readonly text: MainProcessText;
  public readonly ended: Promise<unknown>;
  public readonly errorsEnded: Promise<unknown>;
  public readonly exited: Promise<unknown>;

  public constructor(child: ChildProcessByStdio<null, Readable, Readable>, text: MainProcessText, ended: Promise<unknown>, errorsEnded: Promise<unknown>, exited: Promise<unknown>) {
    this.process = child;
    this.text = text;
    this.ended = ended;
    this.errorsEnded = errorsEnded;
    this.exited = exited;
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
      if (!await Promise.race([Promise.all([exited, ended]).then(() => true), deadline.promise]))
        Assert.fail(`${name} did not end within ${String(limit / 1000)} seconds: ${isExited ? "it exited" : "it still ran"}, its output pipe was ${isEnded ? "closed" : "still open"}, and its error pipe was ${isErrorsEnded ? "closed" : "still open"}. ${this.text.errors}`);
      return await exited;
    }
    finally {
      clearTimeout(timer);
    }
  }
}

export class ElectronMainFixture {
  private static readonly BINARY_MISSING: string = "Electron's binary is not installed; run npm run build to install it.";

  public static start(fixture: string, launchArguments: readonly string[], environment: NodeJS.ProcessEnv = { ...process.env }): StartedMainProcess {
    return ElectronMainFixture.startFile(fileURLToPath(new URL(`./${fixture}`, import.meta.url)), launchArguments, environment);
  }

  public static startFile(main: string, launchArguments: readonly string[], environment: NodeJS.ProcessEnv = { ...process.env }): StartedMainProcess {
    const electron = ElectronMainFixture.findElectron();
    const mainEnvironment = { ...environment };
    delete mainEnvironment["ELECTRON_RUN_AS_NODE"];
    const mainProcess = spawn(electron, [main, ...launchArguments], { stdio: ["ignore", "pipe", "pipe"], env: mainEnvironment });
    const text = new MainProcessText();
    mainProcess.stdout.setEncoding("utf8").on("data", (chunk: string) => text.output += chunk);
    mainProcess.stderr.setEncoding("utf8").on("data", (chunk: string) => text.errors += chunk);
    return new StartedMainProcess(mainProcess, text, once(mainProcess.stdout, "end"), once(mainProcess.stderr, "end"), once(mainProcess, "exit").then(([code]: unknown[]) => code));
  }

  private static findElectron(): string {
    const require = createRequire(import.meta.url);
    const directory = path.dirname(require.resolve("electron/package.json"));
    const pathFile = path.join(directory, "path.txt");
    if (!existsSync(pathFile) || !existsSync(path.join(directory, "dist", readFileSync(pathFile, "utf8"))))
      Assert.fail(ElectronMainFixture.BINARY_MISSING);
    return String(require("electron"));
  }
}
