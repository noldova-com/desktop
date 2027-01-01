/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { ProcessResult } from "../../src/models/processes/process-result.js";
import { ShortcutRunnerFixture } from "./shortcut-runner.fixture.js";

export class ReadShortcutRunnerFixture extends ShortcutRunnerFixture {
  private readonly shortcut: string;

  public constructor(shortcut: string) {
    super();
    this.shortcut = shortcut;
  }

  public override captureAsync(command: string, commandArguments: readonly string[], directory: string, timeout: number, environment?: NodeJS.ProcessEnv):
    Promise<ProcessResult> {
    const variable = ["NOLDOVA_DESKTOP_SHORTCUT", "NOLDOVA_DESKTOP_SHORTCUT_REMOVED"].find(t => environment?.[t] === this.shortcut);
    const changed = Object.isUndefined(variable) ? commandArguments : ShortcutRunnerFixture.change(commandArguments,
      t => `$reader = [System.IO.File]::Open($env:${variable}, 'Open', 'Read', 'Read')\n${t}`);
    return super.captureAsync(command, changed, directory, timeout, environment);
  }
}
