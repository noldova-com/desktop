/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { type JsonObject, JsonReader } from "@noldova/context.json";
import { FolderCreation } from "@noldova/desktop.runtime";

import type { IDeviceFileStore } from "../interfaces/i-device-file-store.js";
import { Resources } from "../resources.js";
import { FilePresence } from "./file-presence.js";

export class DeviceFileStore implements IDeviceFileStore {
  private readonly folder: string;
  private readonly file: string;
  private readonly temporary: string;
  private working: Promise<unknown> = Promise.resolve();

  public constructor(folder: string, fileName: string) {
    ArgumentException.throwIfNullOrWhitespace(fileName, Resources.fileNameParameter);

    this.folder = folder;
    this.file = join(folder, fileName);
    this.temporary = `${this.file}${Resources.temporarySuffix}`;
  }

  public readAsync(): Promise<JsonObject | null> {
    return this.runAsync(() => this.readNowAsync());
  }

  public writeAsync(value: JsonObject, isLasting: boolean = false): Promise<void> {
    return this.runAsync(() => this.writeNowAsync(value, isLasting));
  }

  public deleteAsync(): Promise<void> {
    return this.runAsync(async () => {
      await rm(this.temporary, { force: true });
      await rm(this.file, { force: true });
    });
  }

  private runAsync<T>(run: () => Promise<T>): Promise<T> {
    const work = this.working.catch(() => undefined).then(run);
    this.working = work;
    return work;
  }

  private async readNowAsync(): Promise<JsonObject | null> {
    const text = await this.readTextAsync();
    return Object.isNull(text) ? null : JsonReader.parse(text).toJson();
  }

  private async readTextAsync(): Promise<string | null> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await readFile(this.file, Resources.textEncoding);
      }
      catch (error) {
        if (FilePresence.isMissing(error))
          return null;
        if (attempt >= Resources.deviceFileReadLimit)
          throw error;
      }
      await delay(Resources.deviceFileReadDelay);
    }
  }

  private async writeNowAsync(value: JsonObject, isLasting: boolean): Promise<void> {
    await FolderCreation.createAsync(this.folder);
    try {
      await writeFile(this.temporary, JSON.stringify(value), { encoding: Resources.textEncoding, mode: Resources.privateFileMode, flush: isLasting });
      await rename(this.temporary, this.file);
    }
    catch (error) {
      await Promise.allSettled([rm(this.temporary, { force: true })]);
      throw error;
    }
  }
}
