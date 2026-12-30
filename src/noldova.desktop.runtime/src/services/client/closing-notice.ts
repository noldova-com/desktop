/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IRuntimeClientListener } from "../../interfaces/i-runtime-client-listener.js";

export class ClosingNotice {
  private readonly delay: number;
  private readonly listener: IRuntimeClientListener;
  private ownedSince: number | null = null;
  private isShown: boolean = false;

  public constructor(delay: number, listener: IRuntimeClientListener) {
    this.delay = delay;
    this.listener = listener;
  }

  public update(now: number, isOwned: boolean, isOther: boolean): void {
    this.ownedSince = isOwned ? this.ownedSince ?? now : null;
    const isClosing = isOther && !Object.isNull(this.ownedSince) && now - this.ownedSince >= this.delay;
    if (isClosing === this.isShown)
      return;
    this.isShown = isClosing;
    this.listener.onClosing?.(isClosing);
  }
}
