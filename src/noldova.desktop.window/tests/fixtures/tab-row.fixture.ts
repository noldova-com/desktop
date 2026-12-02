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

  public async settleAsync(): Promise<void> {
    this.fixture.detectChanges();
    await this.fixture.whenStable();
  }
}
