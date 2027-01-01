/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";

import "@noldova/context.core";

import type { ProcessResult } from "../../src/models/processes/process-result.js";
import { Resources } from "../../src/resources.js";
import { ProcessRunner } from "../../src/services/processes/process-runner.js";

export class HeldShortcutRunnerFixture extends ProcessRunner {
  private static readonly CHECK: string = "  $target = ";

  private readonly shortcut: string;
  private readonly attempts: string;
  private readonly isStopped: boolean;

  public constructor(shortcut: string, attempts: string, isStopped: boolean) {
    super();
    this.shortcut = shortcut;
    this.attempts = attempts;
    this.isStopped = isStopped;
  }

  public createAsync(target: string, folder: string): Promise<void> {
    const script = HeldShortcutRunnerFixture.encode(Resources.shortcutCreateScript);
    return this.requireAsync(Resources.windowsPowershellCommand, [...Resources.powershellOptions, script], folder, Resources.shortcutTimeout,
      { ...process.env, NOLDOVA_DESKTOP_SHORTCUT_CREATED: this.shortcut, NOLDOVA_DESKTOP_SHORTCUT_TARGET: target });
  }

  public override async captureAsync(command: string, commandArguments: readonly string[], directory: string, timeout: number,
    environment?: NodeJS.ProcessEnv): Promise<ProcessResult> {
    const script = Buffer.from(commandArguments.at(-1) ?? String.empty, "base64").toString("utf16le");
    const interfered = script.replace(HeldShortcutRunnerFixture.CHECK, () => this.interfere());
    return await super.captureAsync(command, [...commandArguments.slice(0, -1), HeldShortcutRunnerFixture.encode(interfered)], directory, timeout,
      { ...environment, TMP: path.dirname(this.attempts), TEMP: path.dirname(this.attempts), NOLDOVA_DESKTOP_ATTEMPTS: this.attempts });
  }

  private interfere(): string {
    const link = `$env:${Resources.removedShortcutVariable}`;
    const attempts = [["write", `[System.IO.File]::WriteAllText(${link}, 'other')`], ["move", `[System.IO.File]::Move(${link}, "${link}.moved")`],
      ["delete", `[System.IO.File]::Delete(${link})`]];
    return [
      ...attempts.map(([name, action]) =>
        `  try { ${action}; $answer = '${name} done' } catch { $answer = '${name} refused' }\n`
        + `  [System.IO.File]::AppendAllText($env:NOLDOVA_DESKTOP_ATTEMPTS, "$answer\`n")`),
      ...(this.isStopped ? ["  [System.Environment]::Exit(9)"] : []),
      HeldShortcutRunnerFixture.CHECK
    ].join("\n");
  }

  private static encode(script: string): string {
    return Buffer.from(script, "utf16le").toString("base64");
  }
}
