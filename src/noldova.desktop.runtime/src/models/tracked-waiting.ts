/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WaitingItem } from "@noldova/desktop.protocol";

export class TrackedWaiting {
  public readonly owner: string;
  public readonly item: WaitingItem;

  public constructor(owner: string, item: WaitingItem) {
    this.owner = owner;
    this.item = item;
  }
}
