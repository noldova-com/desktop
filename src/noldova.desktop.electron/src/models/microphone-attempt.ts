/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IMicrophoneCapture } from "../interfaces/i-microphone-capture.js";
import type { OpenWindow } from "../services/open-window.js";
import type { RuntimeCaller } from "../services/runtime-caller.js";

export class MicrophoneAttempt {
  public readonly id: number;
  public readonly open: OpenWindow;
  public readonly windowId: number;
  public readonly receiver: RuntimeCaller;
  public capture: IMicrophoneCapture | null = null;
  public limit: NodeJS.Timeout | null = null;
  public unanswered: number = 0;

  public constructor(id: number, open: OpenWindow, receiver: RuntimeCaller) {
    this.id = id;
    this.open = open;
    this.windowId = open.window.webContents.id;
    this.receiver = receiver;
  }

  public release(): void {
    if (!Object.isNull(this.limit))
      clearTimeout(this.limit);
    this.limit = null;
    this.capture?.close();
    this.capture = null;
  }
}
