/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class StartExplanation {
  public readonly text: string;
  public readonly visible: boolean;

  public constructor(text: string, visible: boolean) {
    this.text = text;
    this.visible = visible;
  }
}
