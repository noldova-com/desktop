/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { ComponentFixture } from "@angular/core/testing";

import type { ViewTab } from "../../src/app/models/layout/view-tab";
import type { LayoutService } from "../../src/app/services/layout.service";
import { ButtonRowGeometry } from "./button-row-geometry";
import { DomFixture } from "./dom.fixture";

export class TabRowFixture {
  private readonly fixture: ComponentFixture<unknown>;
  private readonly layout: LayoutService;

  public constructor(fixture: ComponentFixture<unknown>, layout: LayoutService) {
    this.fixture = fixture;
    this.layout = layout;
  }

  public group(tab: ViewTab): HTMLElement {
    const id = this.layout.layout().groupOf(tab)?.id;
    return DomFixture.one(DomFixture.host(this.fixture), `nol-tab-group[data-group="${id}"]`);
  }

  public actions(tab: ViewTab): HTMLButtonElement[] {
    return DomFixture.allOf(this.group(tab), ".nol-tab-group-actions button", HTMLButtonElement);
  }

  public button(tab: ViewTab, label: string): HTMLButtonElement {
    return DomFixture.present(this.actions(tab).find(t => t.getAttribute("aria-label") === label));
  }

  public part(tab: ViewTab, selector: string): HTMLElement {
    return DomFixture.one(this.group(tab), selector);
  }

  public scroller(tab: ViewTab): HTMLElement {
    return this.part(tab, ".nol-tab-group-scroller");
  }

  public actionsBar(tab: ViewTab): HTMLElement {
    return this.part(tab, ".nol-tab-group-scroller > .nol-tab-group-actions");
  }

  public async abuttingActionsWidthAsync(tab: ViewTab): Promise<number> {
    return await this.settledActionsWidthAsync(tab, (label, bar) => expect(Math.abs(bar.left - label.right)).toBeLessThan(1 / devicePixelRatio));
  }

  public async fittingActionsWidthAsync(tab: ViewTab): Promise<number> {
    return await this.settledActionsWidthAsync(tab, (label, bar) => expect(label.right).toBeLessThanOrEqual(bar.left));
  }

  public measure(tab: ViewTab): ButtonRowGeometry {
    const rects = this.actions(tab).map(t => t.getBoundingClientRect());
    const isReversed = document.documentElement.dir === "rtl";
    return new ButtonRowGeometry(
      rects.map(t => t.top - (rects[0]?.top ?? Number.NaN)),
      rects.map(t => t.height - (rects[0]?.height ?? Number.NaN)),
      rects.slice(1).map((t, index) => isReversed ? (rects[index]?.left ?? Number.NaN) - t.right : t.left - (rects[index]?.right ?? Number.NaN)));
  }

  public async settleAsync(): Promise<void> {
    this.fixture.detectChanges();
    await this.fixture.whenStable();
  }

  private async settledActionsWidthAsync(tab: ViewTab, place: (label: DOMRect, bar: DOMRect) => void): Promise<number> {
    await vi.waitFor(() => {
      const width = this.actionsBar(tab).getBoundingClientRect().width;
      expect(this.scroller(tab).style.getPropertyValue("--nol-tab-group-actions-width")).toBe(`${width}px`);
      place(this.part(tab, `nol-tab[data-tab-key="${tab.key}"]`).getBoundingClientRect(), this.actionsBar(tab).getBoundingClientRect());
    });
    return this.actionsBar(tab).getBoundingClientRect().width;
  }
}
