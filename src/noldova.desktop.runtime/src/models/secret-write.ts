/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

export class SecretWrite {
  public readonly result: Promise<void>;
  public readonly settled: Promise<void>;
  private readonly signal: AbortSignal | null;
  private next: SecretWrite | null = null;

  public constructor(result: Promise<void>, settled: Promise<void>, signal: AbortSignal | null) {
    this.result = result;
    this.settled = settled;
    this.signal = signal;
  }

  public get isEnded(): boolean {
    return this.signal?.aborted === true;
  }

  public get newer(): SecretWrite | null {
    let newer = this.next;
    while (!Object.isNull(newer) && newer.isEnded)
      newer = newer.next;
    return newer;
  }

  public follow(earlier: SecretWrite): void {
    earlier.next = this;
  }
}
