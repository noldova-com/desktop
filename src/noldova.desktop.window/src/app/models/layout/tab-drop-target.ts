/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DropTarget } from "./drop-target.js";
import type { Layout } from "./layout.js";
import type { Tab } from "./tab.js";

export class TabDropTarget extends DropTarget {
  public readonly groupId: number;
  public readonly index: number;
  public readonly setId: string | null | undefined;

  public constructor(groupId: number, index: number, setId?: string | null) {
    super();

    this.groupId = groupId;
    this.index = Math.max(0, Math.round(index));
    this.setId = setId;
  }

  public override place(layout: Layout, tab: Tab, available: Layout = layout): Layout {
    const tabs = layout.group(this.groupId)?.tabs ?? [];
    const next = available.group(this.groupId)?.tabs[this.index] ?? null;
    const index = tabs.findIndex(t => t.equals(next));
    return layout.moveTab(tab, this.groupId, index < 0 ? tabs.length : index);
  }

  public override preview(): null {
    return null;
  }

  public override equals(other: DropTarget | null): boolean {
    return other instanceof TabDropTarget && other.isAt(this.groupId, this.index) && other.setId === this.setId;
  }

  public isAt(groupId: number, index: number): boolean {
    return this.groupId === groupId && this.index === index;
  }
}
