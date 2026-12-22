/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class WithdrawalListener {
  public readonly name: string;
  public readonly listener: () => void;

  public constructor(name: string, listener: () => void) {
    this.name = name;
    this.listener = listener;
  }
}
