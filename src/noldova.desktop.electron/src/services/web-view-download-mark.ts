/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFile, writeFile } from "node:fs/promises";
import { basename } from "node:path";

import "@noldova/context.core";

import type { IMainProcessEnvironment } from "../interfaces/i-main-process-environment.js";
import type { IProgramHost } from "../interfaces/i-program-host.js";
import { Resources } from "../resources.js";

export class WebViewDownloadMark {
  private readonly process: Pick<IMainProcessEnvironment, "platform" | "execPath" | "env">;
  private readonly programs: Pick<IProgramHost, "runAsync">;
  private readonly log: (text: string) => void;

  public constructor(process: Pick<IMainProcessEnvironment, "platform" | "execPath" | "env">, programs: Pick<IProgramHost, "runAsync">,
    log: (text: string) => void) {
    this.process = process;
    this.programs = programs;
    this.log = log;
  }

  public get isNeeded(): boolean {
    return this.process.platform === Resources.macPlatform;
  }

  public async carryAsync(source: string, copy: string): Promise<void> {
    if (this.process.platform !== Resources.windowsPlatform)
      return;
    try {
      await writeFile(`${copy}${Resources.windowsZoneStream}`, await readFile(`${source}${Resources.windowsZoneStream}`));
    }
    catch (error) {
      this.log(Resources.formatWebViewDownloadNotMarked(String(error)));
    }
  }

  public async writeAsync(path: string): Promise<void> {
    const value = Resources.formatQuarantine(Math.floor(Date.now() / 1000), basename(this.process.execPath));
    try {
      await this.programs.runAsync(Resources.attributeProgram, [...Resources.quarantineArguments, value, path], this.process.env);
    }
    catch (error) {
      this.log(Resources.formatWebViewDownloadNotMarked(String(error)));
    }
  }
}
