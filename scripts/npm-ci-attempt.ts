/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class NpmCiAttempt {
  public readonly status: number;
  public readonly log: string;

  public constructor(status: number, log: string) {
    this.status = status;
    this.log = log;
  }
}
