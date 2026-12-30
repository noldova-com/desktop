/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IKeptTabGroup } from "../interfaces/i-kept-tab-group.js";
import { DocumentTab } from "./layout/document-tab.js";
import type { Layout } from "./layout/layout.js";

export class PendingTabGroup {
  public readonly moduleId: string;
  public readonly document: string;
  public readonly group: IKeptTabGroup;
  public readonly isEarly: boolean;
  public readonly order: number;

  public constructor(moduleId: string, document: string, group: IKeptTabGroup, isEarly: boolean, order: number) {
    this.moduleId = moduleId;
    this.document = document;
    this.group = group;
    this.isEarly = isEarly;
    this.order = order;
  }

  public isKnownTo(layout: Layout): boolean {
    return this.isEarly && this.group.instances.some(t => layout.isOpen(new DocumentTab(this.document, t)));
  }
}
