/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";

import type { IDeviceFileStore } from "../interfaces/i-device-file-store.js";
import { Resources } from "../resources.js";

export class MicrophoneConsent {
  private readonly store: Pick<IDeviceFileStore, "readAsync">;
  private readonly receiver: string;
  private readonly log: (text: string) => void;
  private isOn: boolean = false;

  public constructor(store: Pick<IDeviceFileStore, "readAsync">, receiver: string, log: (text: string) => void) {
    this.store = store;
    this.receiver = receiver;
    this.log = log;
  }

  public get isGiven(): boolean {
    return this.isOn;
  }

  public async readAsync(): Promise<void> {
    try {
      const saved = await this.store.readAsync();
      this.isOn = !Object.isNull(saved) && JsonReader.fromValue(saved).readString(Resources.receiverField) === this.receiver;
    }
    catch (error) {
      this.log(Resources.formatMicrophoneConsentNotRead(String(error)));
    }
  }
}
