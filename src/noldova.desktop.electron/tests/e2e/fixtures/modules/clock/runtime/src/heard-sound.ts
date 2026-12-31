/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IMicrophoneReceiver } from "@noldova/desktop.runtime";

export class HeardSound implements IMicrophoneReceiver {
  private started: number = 0;
  private ended: number = 0;
  private pieces: number = 0;
  private late: number = 0;
  private loudest: number = 0;

  public onStarted(): void {
    this.started++;
  }

  public onSound(samples: Int16Array): void {
    this.pieces++;
    if (this.started === this.ended)
      this.late++;
    this.loudest = samples.reduce((loudest, sample) => Math.max(loudest, Math.abs(sample)), this.loudest);
  }

  public onEnded(): void {
    this.ended++;
  }

  public toJson(): Readonly<Record<string, number>> {
    return { started: this.started, ended: this.ended, pieces: this.pieces, late: this.late, loudest: this.loudest };
  }
}
