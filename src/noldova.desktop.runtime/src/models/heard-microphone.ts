/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IMicrophoneReceiver } from "../interfaces/i-microphone-receiver.js";

export class HeardMicrophone {
  public readonly connection: number;
  public readonly attempt: number;
  public readonly receiver: IMicrophoneReceiver;

  public constructor(connection: number, attempt: number, receiver: IMicrophoneReceiver) {
    this.connection = connection;
    this.attempt = attempt;
    this.receiver = receiver;
  }
}
