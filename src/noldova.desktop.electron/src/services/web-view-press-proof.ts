/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class WebViewPressProof {
  public readonly count: number;
  public readonly pressedAt: number;
  public readonly isPages: Promise<boolean>;
  private readonly readHeld: () => boolean;
  private readonly readLast: () => boolean;

  public constructor(count: number, pressedAt: number, isPages: Promise<boolean>, readHeld: () => boolean, readLast: () => boolean) {
    this.count = count;
    this.pressedAt = pressedAt;
    this.isPages = isPages;
    this.readHeld = readHeld;
    this.readLast = readLast;
  }

  public get isHeld(): boolean {
    return this.readHeld();
  }

  public get isLast(): boolean {
    return this.readLast();
  }
}
