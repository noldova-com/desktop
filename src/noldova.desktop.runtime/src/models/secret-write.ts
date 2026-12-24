/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class SecretWrite {
  public readonly result: Promise<void>;
  public readonly settled: Promise<void>;

  public constructor(result: Promise<void>, settled: Promise<void>) {
    this.result = result;
    this.settled = settled;
  }
}
