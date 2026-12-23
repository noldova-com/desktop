/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";

import { Resources } from "../../resources.js";
import { FilePresence } from "../files/file-presence.js";
import { OneStepFile } from "../files/one-step-file.js";

export class LetGoLosses {
  private readonly file: string;

  public constructor(folder: string, series: string) {
    this.file = path.join(folder, `${series}${Resources.letGoFileEnd}`);
  }

  public async readAsync(): Promise<ReadonlySet<string>> {
    const text = await FilePresence.unlessMissingAsync(readFile(this.file, Resources.utf8Encoding)) ?? String.empty;
    return new Set(text.split(Resources.lineSeparator).filter(t => t.length > 0));
  }

  public async addAsync(entries: readonly string[]): Promise<void> {
    const known = await this.readAsync();
    await OneStepFile.replaceAsync(this.file, [...new Set([...known, ...entries])].map(t => `${t}${Resources.lineSeparator}`).join(String.empty));
  }
}
