/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

export class FakeVideoEvent {
  public readonly target: object | null;
  public readonly isTrusted: boolean;
  public readonly type: string;
  public readonly key?: string;

  public constructor(target: object | null, isTrusted: boolean, type: string = "", key?: string) {
    this.target = target;
    this.isTrusted = isTrusted;
    this.type = type;
    if (!Object.isUndefined(key))
      this.key = key;
  }
}
