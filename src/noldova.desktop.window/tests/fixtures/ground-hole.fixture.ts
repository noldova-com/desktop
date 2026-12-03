/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Tab } from "../../src/app/models/layout/tab";
import type { LayoutService } from "../../src/app/services/layout.service";

export class GroundHoleFixture {
  private readonly host: HTMLElement;
  private readonly layout: LayoutService;
  private readonly tab: Tab;

  public constructor(host: HTMLElement, layout: LayoutService, tab: Tab) {
    this.host = host;
    this.layout = layout;
    this.tab = tab;
  }

  public get card(): HTMLElement {
    const card = this.host.querySelector<HTMLElement>(`nol-tab-group[data-group="${this.group}"] nol-panel-card`);
    if (Object.isNull(card))
      throw new Error(`No card shows ${this.tab.key}.`);
    return card;
  }

  public get hole(): SVGRectElement {
    const group = this.group;
    const hole = this.host.querySelector<SVGRectElement>(`.nol-workspace-hole[data-hole="${group}"]`);
    if (Object.isNull(hole))
      throw new Error(`The ground has no hole for group ${group}.`);
    return hole;
  }

  private get group(): number {
    const group = this.layout.layout().groupOf(this.tab);
    if (Object.isNull(group))
      throw new Error(`No group holds ${this.tab.key}.`);
    return group.id;
  }

  public get offset(): number {
    const workspace = this.card.closest("nol-workspace")?.getBoundingClientRect() ?? new DOMRect();
    const card = this.card.getBoundingClientRect();
    const hole = getComputedStyle(this.hole);
    return Math.max(Math.abs(card.left - workspace.left - Number.parseFloat(hole.x)), Math.abs(card.top - workspace.top - Number.parseFloat(hole.y)),
      Math.abs(card.width - Number.parseFloat(hole.width)), Math.abs(card.height - Number.parseFloat(hole.height)));
  }

  public get isRoundedLikeTheCard(): boolean {
    const radius = getComputedStyle(this.hole).rx;
    return Number.parseFloat(radius) > 0 && radius === getComputedStyle(this.card).borderTopLeftRadius;
  }
}
