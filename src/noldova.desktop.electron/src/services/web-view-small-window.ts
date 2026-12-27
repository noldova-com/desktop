/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { Resources } from "../resources.js";

export class WebViewSmallWindow {
  private readonly now: () => number;
  private readonly leaving: Map<string, () => void> = new Map();
  private taker: string | null = null;
  private takenAt: number = 0;

  public constructor(now: () => number) {
    this.now = now;
  }

  public take(view: string): void {
    this.taker = view;
    this.takenAt = this.now();
    for (const [other, stay] of [...this.leaving])
      if (other !== view)
        stay();
  }

  public isTakenFrom(view: string): boolean {
    return !Object.isNull(this.taker) && this.taker !== view && this.now() - this.takenAt < Resources.videoTakeMemory;
  }

  public startLeave(view: string, stay: () => void): void {
    this.leaving.set(view, stay);
  }

  public endLeave(view: string): void {
    this.leaving.delete(view);
  }
}
