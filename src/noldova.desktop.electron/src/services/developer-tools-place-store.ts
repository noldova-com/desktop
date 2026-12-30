/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IDeviceFileStore } from "../interfaces/i-device-file-store.js";
import { DeveloperToolsPlace } from "../models/developer-tools-place.js";
import { Resources } from "../resources.js";

export class DeveloperToolsPlaceStore {
  private readonly file: IDeviceFileStore;
  private readonly log: (text: string) => void;
  private place: DeveloperToolsPlace = DeveloperToolsPlace.createDefault();
  private writing: Promise<void> | null = null;
  private isRead: boolean = false;
  private isChanged: boolean = false;

  public constructor(file: IDeviceFileStore, log: (text: string) => void) {
    this.file = file;
    this.log = log;
  }

  public async readAsync(): Promise<DeveloperToolsPlace> {
    if (this.isRead)
      return this.place;
    const read = await this.loadAsync();
    if (!this.isRead)
      this.place = read;
    this.isRead = true;
    return this.place;
  }

  public async changeAsync(change: (place: DeveloperToolsPlace) => DeveloperToolsPlace): Promise<void> {
    if (!this.isRead)
      await this.readAsync();
    this.place = change(this.place);
    this.isChanged = true;
    this.writing ??= this.writeAsync();
    await this.writing;
  }

  private async loadAsync(): Promise<DeveloperToolsPlace> {
    try {
      const saved = await this.file.readAsync();
      return Object.isNull(saved) ? DeveloperToolsPlace.createDefault() : DeveloperToolsPlace.fromJson(saved);
    }
    catch (error) {
      this.log(Resources.formatDeveloperToolsPlaceUnreadable(String(error)));
      return DeveloperToolsPlace.createDefault();
    }
  }

  private async writeAsync(): Promise<void> {
    while (this.isChanged) {
      this.isChanged = false;
      await this.file.writeAsync(this.place.toJson()).catch((error: unknown) => this.log(Resources.formatDeveloperToolsPlaceNotKept(String(error))));
    }
    this.writing = null;
  }
}
