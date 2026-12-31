/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { CustomScheme } from "electron";

import type { IMicrophoneCapture } from "./i-microphone-capture.js";
import type { IMicrophoneListener } from "./i-microphone-listener.js";

export interface IMicrophoneHost {
  readonly scheme: CustomScheme;
  readonly receiver: string;

  readOwnerAsync(deviceFolder: string): Promise<string>;
  open(listener: IMicrophoneListener): IMicrophoneCapture;
}
