/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ComponentFixture } from "@angular/core/testing";
import type {} from "@vitest/browser-playwright";
import { userEvent } from "vitest/browser";

import type { Tab } from "../../src/app/models/layout/tab";
import { DomFixture } from "./dom.fixture";

export class AllTabsFixture {
  private static readonly MENU: string = ".cdk-overlay-container .nol-tab-group-overflow-menu";

  private readonly fixture: ComponentFixture<unknown>;

  public constructor(fixture: ComponentFixture<unknown>) {
    this.fixture = fixture;
  }

  public row(tab: Tab): HTMLElement {
    return DomFixture.one(document, `${AllTabsFixture.MENU} [data-tab="${tab.key}"]`);
  }

  public async openByKeyAsync(): Promise<void> {
    DomFixture.one(DomFixture.host(this.fixture), ".nol-tab-group-overflow").focus();
    await userEvent.keyboard("{Enter}");
    this.fixture.detectChanges();
    await this.fixture.whenStable();
  }

  public async closeByKeyAsync(): Promise<void> {
    await userEvent.keyboard("{Escape}{Escape}");
    await vi.waitFor(() => expect(DomFixture.maybe(document, AllTabsFixture.MENU)).toBeNull());
  }

  public async moveToAsync(tab: Tab): Promise<void> {
    const steps = DomFixture.all(document, `${AllTabsFixture.MENU} > button`).indexOf(this.row(tab));
    for (let step = 0; step < steps; step++)
      await userEvent.keyboard("{ArrowDown}");
  }
}
