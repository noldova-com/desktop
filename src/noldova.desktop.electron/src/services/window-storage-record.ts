/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IDeviceFileStore } from "../interfaces/i-device-file-store.js";
import { Resources } from "../resources.js";

export class WindowStorageRecord {
  private readonly store: IDeviceFileStore;
  private readonly log: (text: string) => void;
  private hasReported: boolean = false;
  private hasKept: boolean = false;
  private recorded: Promise<boolean> | null = null;

  public constructor(store: IDeviceFileStore, log: (text: string) => void) {
    this.store = store;
    this.log = log;
  }

  public async checkAsync(): Promise<void> {
    const isRecorded = await this.readOnceAsync();
    if (!isRecorded || this.hasReported)
      return;
    this.hasReported = true;
    this.log(Resources.windowStorageNotKept);
  }

  public async keepAsync(): Promise<void> {
    if (this.hasKept)
      return;
    this.hasKept = true;
    try {
      if (await this.readOnceAsync())
        return;
      this.recorded = Promise.resolve(true);
      await this.store.writeAsync({ [Resources.windowStorageKeptField]: true });
    }
    catch (error) {
      this.log(Resources.formatWindowStorageRecordUnsaved(String(error)));
    }
  }

  private readOnceAsync(): Promise<boolean> {
    this.recorded ??= this.readAsync();
    return this.recorded;
  }

  private async readAsync(): Promise<boolean> {
    try {
      return !Object.isNull(await this.store.readAsync());
    }
    catch (error) {
      this.log(Resources.formatWindowStorageRecordUnread(String(error)));
      return false;
    }
  }
}
