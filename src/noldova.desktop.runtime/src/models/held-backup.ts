/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class HeldBackup {
  public readonly id: string | null;
  public readonly madeAt: string;
  public readonly size: number;
  public readonly file: string;
  public readonly problem: string | null;

  public constructor(id: string | null, madeAt: string, size: number, file: string, problem: string | null = null) {
    this.id = id;
    this.madeAt = madeAt;
    this.size = size;
    this.file = file;
    this.problem = problem;
  }
}
