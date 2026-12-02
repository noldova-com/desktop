/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class ButtonLook {
  public readonly pressed: string | null;
  public readonly background: string;

  public constructor(pressed: string | null, background: string) {
    this.pressed = pressed;
    this.background = background;
  }
}
