/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { TestBed } from "@angular/core/testing";

import type { Tab } from "../../src/app/models/layout/tab";
import { TabFocusService } from "../../src/app/services/tab-focus.service";

export class PageFocusFixture {
  public readonly tab: Tab;
  public readonly page: HTMLDivElement;
  public readonly field: HTMLInputElement;

  private constructor(tab: Tab, page: HTMLDivElement, field: HTMLInputElement) {
    this.tab = tab;
    this.page = page;
    this.field = field;
  }

  public static note(tab: Tab): PageFocusFixture {
    const page = document.body.appendChild(document.createElement("div"));
    const field = page.appendChild(document.createElement("input"));
    TestBed.inject(TabFocusService).notePage(tab, page, field);
    return new PageFocusFixture(tab, page, field);
  }

  public showFrom(focused: HTMLElement): Element | null {
    focused.focus();
    TestBed.inject(TabFocusService).focusPage(this.tab);
    TestBed.tick();
    return document.activeElement;
  }

  public remove(): void {
    this.page.remove();
  }
}
