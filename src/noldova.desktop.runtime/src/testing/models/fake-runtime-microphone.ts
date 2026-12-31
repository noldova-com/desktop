/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Fake } from "@noldova/desktop.protocol/testing";

import type { IMicrophoneReceiver } from "../../interfaces/i-microphone-receiver.js";
import type { IRuntimeMicrophone } from "../../interfaces/i-runtime-microphone.js";

export class FakeRuntimeMicrophone extends Fake<IRuntimeMicrophone> implements IRuntimeMicrophone {
  private readonly receivers: Set<IMicrophoneReceiver> = new Set<IMicrophoneReceiver>();

  public readonly receive: IRuntimeMicrophone["receive"] = receiver => this.listen("receive", [receiver], this.receivers, receiver);

  public raiseStarted(window: number): void {
    this.raiseLive(this.receivers, t => t.onStarted(window));
  }

  public raiseSound(samples: Int16Array): void {
    this.raiseLive(this.receivers, t => t.onSound(samples));
  }

  public raiseEnded(): void {
    this.raiseLive(this.receivers, t => t.onEnded());
  }
}
