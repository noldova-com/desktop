/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class FakeVideoEvent {
  public readonly target: object | null;
  public readonly isTrusted: boolean;

  public constructor(target: object | null, isTrusted: boolean) {
    this.target = target;
    this.isTrusted = isTrusted;
  }
}
