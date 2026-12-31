/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IMicrophoneReceiver } from "@noldova/desktop.runtime";

import { MicrophoneReceiverFailedException } from "../exceptions/microphone-receiver-failed.exception.js";

export class MicrophoneReceiverFixture implements IMicrophoneReceiver {
  public readonly heard: string[] = [];
  public failsOn: string | null = null;
  public readonly acts: Map<string, () => void> = new Map();

  public onStarted(window: number): void {
    this.note("started", `started ${window}`);
  }

  public onSound(samples: Int16Array): void {
    this.note("sound", samples.join(","));
  }

  public onEnded(): void {
    this.note("ended", "ended");
  }

  private note(kind: string, text: string): void {
    this.heard.push(text);
    this.acts.get(kind)?.();
    if (this.failsOn === kind)
      throw new MicrophoneReceiverFailedException();
  }
}
