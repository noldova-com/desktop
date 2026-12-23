/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class HeldBackup {
  public readonly id: string;
  public readonly madeAt: string;
  public readonly size: number;

  public constructor(id: string, madeAt: string, size: number) {
    this.id = id;
    this.madeAt = madeAt;
    this.size = size;
  }
}
