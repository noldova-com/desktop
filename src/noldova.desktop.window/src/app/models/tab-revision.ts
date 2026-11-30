/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Tab } from "./layout/tab.js";

export class TabRevision {
  public readonly tab: Tab;
  public readonly revision: number;

  public constructor(tab: Tab, revision: number) {
    this.tab = tab;
    this.revision = revision;
  }
}
