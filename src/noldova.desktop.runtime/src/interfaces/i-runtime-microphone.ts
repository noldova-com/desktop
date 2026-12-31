/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IMicrophoneReceiver } from "./i-microphone-receiver.js";

export interface IRuntimeMicrophone {
  receive(receiver: IMicrophoneReceiver): () => void;
}
