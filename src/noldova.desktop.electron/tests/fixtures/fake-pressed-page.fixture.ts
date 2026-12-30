/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class FakePressedPage {
  public readonly calls: string[] = [];
  public isGone: boolean = false;

  public isDestroyed(): boolean {
    return this.isGone;
  }

  public focus(): void {
    this.calls.push("focus");
  }

  public sendInputEvent(event: object): void {
    this.calls.push(JSON.stringify(event));
  }
}
