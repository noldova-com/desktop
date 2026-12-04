/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

export class PendingWindowState {
  public readonly text: string | null;

  public constructor(text: string | null) {
    this.text = text;
  }
}
