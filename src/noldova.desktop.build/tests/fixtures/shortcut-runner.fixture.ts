/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { Resources } from "../../src/resources.js";
import { ProcessRunner } from "../../src/services/processes/process-runner.js";

export abstract class ShortcutRunnerFixture extends ProcessRunner {
  public createAsync(shortcut: string, target: string, folder: string): Promise<void> {
    return this.requireAsync(Resources.windowsPowershellCommand, [...Resources.powershellOptions, ShortcutRunnerFixture.encode(Resources.shortcutCreateScript)], folder,
      Resources.shortcutTimeout, { ...process.env, NOLDOVA_DESKTOP_SHORTCUT_CREATED: shortcut, NOLDOVA_DESKTOP_SHORTCUT_TARGET: target });
  }

  protected static change(commandArguments: readonly string[], change: (script: string) => string): readonly string[] {
    const script = Buffer.from(commandArguments.at(-1) ?? String.empty, "base64").toString("utf16le");
    return [...commandArguments.slice(0, -1), ShortcutRunnerFixture.encode(change(script))];
  }

  private static encode(script: string): string {
    return Buffer.from(script, "utf16le").toString("base64");
  }
}
