/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { stat } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";

import type { ProcessResult } from "../../src/models/processes/process-result.js";
import { Resources } from "../../src/resources.js";
import { ShortcutRunnerFixture } from "./shortcut-runner.fixture.js";

export class HeldShortcutRunnerFixture extends ShortcutRunnerFixture {
  private static readonly CHECK: string = "  $target = ";

  private readonly shortcut: string;
  private readonly attempts: string;
  private readonly isStopped: boolean;
  private readonly replacement: string;

  public placed: bigint | null = null;

  public constructor(shortcut: string, attempts: string, isStopped: boolean, replacement: string) {
    super();
    this.shortcut = shortcut;
    this.attempts = attempts;
    this.isStopped = isStopped;
    this.replacement = replacement;
  }

  public override async captureAsync(command: string, commandArguments: readonly string[], directory: string, timeout: number, environment?: NodeJS.ProcessEnv):
    Promise<ProcessResult> {
    if (environment?.[Resources.removedShortcutVariable] !== this.shortcut)
      return await super.captureAsync(command, commandArguments, directory, timeout, environment);
    await this.createAsync(this.shortcut, this.replacement, directory);
    this.placed = (await stat(this.shortcut, { bigint: true })).ino;
    const changed = ShortcutRunnerFixture.change(commandArguments, t => t.replace(HeldShortcutRunnerFixture.CHECK, () => this.interfere()));
    return await super.captureAsync(command, changed, directory, timeout,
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
}
