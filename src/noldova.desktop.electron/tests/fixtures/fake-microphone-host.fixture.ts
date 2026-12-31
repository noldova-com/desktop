/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { CustomScheme } from "electron";

import type { IMicrophoneCapture } from "../../src/interfaces/i-microphone-capture.js";
import type { IMicrophoneHost } from "../../src/interfaces/i-microphone-host.js";
import type { IMicrophoneListener } from "../../src/interfaces/i-microphone-listener.js";

export class FakeMicrophoneHost implements IMicrophoneHost {
  public readonly scheme: CustomScheme = { scheme: "desktop-microphone" };
  public readonly receiver: string = "recorder";
  public readonly owner: string = "this account, this folder";
  public readonly folders: string[] = [];
  public readonly listeners: IMicrophoneListener[] = [];
  public openCount: number = 0;
  public openFailure: Error | null = null;

  public get last(): IMicrophoneListener | undefined {
    return this.listeners.at(-1);
  }

  public readOwnerAsync(deviceFolder: string): Promise<string> {
    this.folders.push(deviceFolder);
    return Promise.resolve(this.owner);
  }

  public open(listener: IMicrophoneListener): IMicrophoneCapture {
    if (!Object.isNull(this.openFailure))
      throw this.openFailure;
    this.listeners.push(listener);
    this.openCount++;
    let isOpen = true;
    return {
      close: () => {
        if (isOpen)
          this.openCount--;
        isOpen = false;
      }
    };
  }
}
