/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class ConsoleHost {
  public readonly processId: number;
  public readonly started: number;

  public constructor(processId: number, started: number) {
    this.processId = processId;
    this.started = started;
  }
}
