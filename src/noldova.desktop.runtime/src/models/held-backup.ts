/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class HeldBackup {
  public readonly madeAt: string;
  public readonly size: number;

  public constructor(madeAt: string, size: number) {
    this.madeAt = madeAt;
    this.size = size;
  }
}
