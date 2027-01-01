/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { FakeDeviceFileMissingException } from "../exceptions/fake-device-file-missing.exception.js";
import { CreatedDeviceFile } from "./created-device-file.fixture.js";
import { FakeDeviceFileStore } from "./fake-device-file-store.fixture.js";

export class FakeDeviceFiles {
  public readonly created: CreatedDeviceFile[] = [];
  public readonly appearance: FakeDeviceFileStore = new FakeDeviceFileStore();
  public readonly state: FakeDeviceFileStore = new FakeDeviceFileStore();
  public readonly keptTexts: FakeDeviceFileStore;
  public readonly updateReady: FakeDeviceFileStore = new FakeDeviceFileStore();
  public readonly windowState: FakeDeviceFileStore = new FakeDeviceFileStore();
  public readonly windowList: FakeDeviceFileStore = new FakeDeviceFileStore();
  public readonly launcherEntries: FakeDeviceFileStore = new FakeDeviceFileStore();
  public readonly windowStorage: FakeDeviceFileStore = new FakeDeviceFileStore();
  public readonly microphone: FakeDeviceFileStore = new FakeDeviceFileStore();
  public readonly windowStates: Map<string, FakeDeviceFileStore> = new Map();

  public constructor(keptTexts: FakeDeviceFileStore = new FakeDeviceFileStore()) {
    this.keptTexts = keptTexts;
  }

  public create(folder: string, fileName: string): FakeDeviceFileStore {
    this.created.push(new CreatedDeviceFile(folder, fileName));
    switch (fileName) {
      case "appearance.json":
        return this.appearance;
      case "device-state.json":
        return this.state;
      case "kept-texts.json":
        return this.keptTexts;
      case "update-ready.json":
        return this.updateReady;
      case "window-state.json":
        return this.windowState;
      case "window-list.json":
        return this.windowList;
      case "launcher-entries.json":
        return this.launcherEntries;
      case "window-storage.json":
        return this.windowStorage;
      case "microphone.json":
        return this.microphone;
      default:
        return this.createWindowState(fileName);
    }
  }

  private createWindowState(fileName: string): FakeDeviceFileStore {
    if (!fileName.startsWith("window-state-") && !fileName.startsWith("elevated-"))
      throw new FakeDeviceFileMissingException(fileName);
    const store = this.windowStates.get(fileName) ?? new FakeDeviceFileStore();
    this.windowStates.set(fileName, store);
    return store;
  }
}
