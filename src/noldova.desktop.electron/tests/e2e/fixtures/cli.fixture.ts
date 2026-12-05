/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";

export class CliRun {
  public readonly code: number | null;
  public readonly output: string;
  public readonly error: string;

  public constructor(code: number | null, output: string, error: string) {
    this.code = code;
    this.output = output;
    this.error = error;
  }
}

export class CliFixture {
  private static readonly TIMEOUT: number = 30_000;
  private static readonly ENTRY: string = path.resolve("node_modules", "@noldova", "desktop.cli", "services", "cli-entry.js");
  private static readonly APP: string = path.resolve("_build", "development-package");

  public static async runAsync(...commandLine: string[]): Promise<string> {
    const executable = await readFile(path.resolve("_build", "development-app", "path.txt"), "utf8");
    const { stdout } = await promisify(execFile)(executable, [CliFixture.ENTRY, ...commandLine], { env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" }, encoding: "utf8", timeout: CliFixture.TIMEOUT });
    return stdout;
  }

  public static async runJsonAsync(dataDirectory: string, command: string, ...commandArguments: string[]): Promise<JsonReader> {
    return JsonReader.parse(await CliFixture.runAsync("run", command, ...commandArguments, "--json", "--data-dir", dataDirectory));
  }

  public static async runThroughAppAsync(...commandLine: string[]): Promise<CliRun> {
    const environment = { ...process.env };
    delete environment["ELECTRON_RUN_AS_NODE"];
    return await CliFixture.runToCloseAsync([CliFixture.APP, "--no-sandbox", "--command-line", ...commandLine], environment);
  }

  public static async runToEndAsync(...commandLine: string[]): Promise<CliRun> {
    return await CliFixture.runToCloseAsync([CliFixture.ENTRY, ...commandLine], { ...process.env, ELECTRON_RUN_AS_NODE: "1" });
  }

  private static async runToCloseAsync(launchArguments: readonly string[], environment: NodeJS.ProcessEnv): Promise<CliRun> {
    const executable = await readFile(path.resolve("_build", "development-app", "path.txt"), "utf8");
    return await new Promise(resolve => {
      execFile(executable, [...launchArguments], { env: environment, encoding: "utf8", timeout: CliFixture.TIMEOUT }, (error, stdout, stderr) => {
        resolve(new CliRun(Object.isNull(error) ? 0 : Object.isNumber(error.code) ? error.code : null, stdout, stderr));
      });
    });
  }
}
