/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { JsonObject } from "@noldova/context.json";
import { DeviceFileStore } from "@noldova/desktop.electron";

import { FakeDeviceFileStore } from "./fake-device-file-store.fixture.js";

export class DiskDeviceFileStore extends FakeDeviceFileStore {
  private readonly store: DeviceFileStore;

  public constructor(folder: string, fileName: string) {
    super();
    this.store = new DeviceFileStore(folder, fileName);
  }

  public override readAsync(): Promise<JsonObject | null> {
    return this.store.readAsync();
  }

  public override writeAsync(value: JsonObject): Promise<void> {
    return this.store.writeAsync(value, true);
  }

  public override deleteAsync(): Promise<void> {
    return this.store.deleteAsync();
  }
}
