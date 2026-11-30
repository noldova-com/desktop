/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class PortWait {
  public readonly serial: number;
  public readonly wait: PromiseWithResolvers<void> = Promise.withResolvers<void>();

  public constructor(serial: number) {
    this.serial = serial;
  }
}
