/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class FakeLateViewport extends EventTarget {
  public isDeaf: boolean;

  public constructor(isDeaf: boolean) {
    super();
    this.isDeaf = isDeaf;
  }

  public override dispatchEvent(event: Event): boolean {
    return !this.isDeaf && super.dispatchEvent(event);
  }
}
