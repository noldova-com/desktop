/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { TestBed } from "@angular/core/testing";

import { DocumentTab } from "../../../src/app/models/layout/document-tab";
import { ViewTab } from "../../../src/app/models/layout/view-tab";
import { TabFocusService } from "../../../src/app/services/tab-focus.service";
import { DomFixture } from "../../fixtures/dom.fixture";

describe("TabFocusService", () => {
  const plan = new DocumentTab("notes.note", "plan");
  let elements: HTMLButtonElement[];

  beforeEach(() => {
    elements = [new ViewTab("notes.list"), plan].map(tab => {
      const element = document.createElement("button");
      element.dataset["tabKey"] = tab.key;
      return document.body.appendChild(element);
    });
  });

  afterEach(() => elements.forEach(t => t.remove()));

  it("focuses a tab after the next render", () => {
    const focus = TestBed.inject(TabFocusService);

    focus.focus(plan);
    const before = document.activeElement;
    TestBed.tick();

    expect([before, document.activeElement]).toEqual([document.body, elements[1]]);
  });

  it("focuses a tab without scrolling the row that holds it, also when focus was lost, and nothing for a tab that isn't shown", () => {
    const focus = TestBed.inject(TabFocusService);
    const row = document.body.appendChild(document.createElement("div"));
    row.style.cssText = "display: flex; width: 100px; overflow: hidden";
    elements.forEach(t => {
      t.style.cssText = "flex: 0 0 100px";
      row.appendChild(t);
    });
    try {
      focus.focus(plan);
      TestBed.tick();
      focus.focus(new ViewTab("files.tree"));
      TestBed.tick();
      const asked = [document.activeElement, row.scrollLeft];
      elements[1]?.blur();
      focus.focusIfLost(plan);
      TestBed.tick();

      expect([...asked, document.activeElement, row.scrollLeft]).toEqual([elements[1], 0, elements[1], 0]);
    }
    finally {
      row.remove();
    }
  });

  it("focuses a tab after the next render only when focus was lost, and nothing for a tab that isn't shown", () => {
    const focus = TestBed.inject(TabFocusService);
    elements[0]?.focus();

    focus.focusIfLost(plan);
    TestBed.tick();
    const kept = document.activeElement;
    elements[0]?.blur();
    focus.focusIfLost(new ViewTab("files.tree"));
    TestBed.tick();
    const missing = document.activeElement;
    focus.focusIfLost(plan);
    TestBed.tick();

    expect([kept, missing, document.activeElement]).toEqual([elements[0], document.body, elements[1]]);
  });

  it("gives a tab's page back the element it last focused after the next render, and focuses the tab while the page is out of the document, inert, without the element, or the element takes no focus", () => {
    const focus = TestBed.inject(TabFocusService);
    const page = document.body.appendChild(document.createElement("div"));
    const field = page.appendChild(document.createElement("input"));
    const show = (): Element | null => {
      elements[0]?.focus();
      focus.focusPage(plan);
      TestBed.tick();
      return document.activeElement;
    };
    try {
      focus.notePage(plan, page, field);
      const before = document.activeElement;
      focus.focusPage(plan);
      const pending = document.activeElement;
      TestBed.tick();
      const restored = [before, pending, document.activeElement];
      page.inert = true;
      const inert = show();
      page.inert = false;
      field.disabled = true;
      const disabled = show();
      field.disabled = false;
      page.remove();
      const outside = show();
      document.body.append(page);
      field.remove();
      const removed = show();
      page.append(field);
      const back = show();

      expect(restored).toEqual([document.body, document.body, field]);
      expect([inert, disabled, outside, removed, back]).toEqual([elements[1], elements[1], elements[1], elements[1], field]);
    }
    finally {
      page.remove();
    }
  });

  it("gives a tab's page back its last focus only when the focus was lost, focuses only the tab when asked for it, and forgets only the page that goes", () => {
    const focus = TestBed.inject(TabFocusService);
    const list = new ViewTab("notes.list");
    const page = document.body.appendChild(document.createElement("div"));
    const other = document.body.appendChild(document.createElement("div"));
    const field = page.appendChild(document.createElement("input"));
    const box = other.appendChild(document.createElement("input"));
    try {
      focus.notePage(plan, page, field);
      focus.notePage(list, other, box);
      elements[0]?.focus();
      focus.focusIfLost(plan);
      TestBed.tick();
      const kept = document.activeElement;
      elements[0]?.blur();
      focus.focusIfLost(plan);
      TestBed.tick();
      const lost = document.activeElement;
      field.blur();
      focus.focusTabIfLost(plan);
      TestBed.tick();
      const tabOnly = document.activeElement;
      focus.forgetPage(page);
      focus.focusPage(plan);
      focus.focusPage(list);
      TestBed.tick();
      const forgotten = document.activeElement;
      focus.focusPage(plan);
      TestBed.tick();

      expect([kept, lost, tabOnly, forgotten, document.activeElement]).toEqual([elements[0], field, elements[1], box, elements[1]]);
    }
    finally {
      page.remove();
      other.remove();
    }
  });

  it("asks a tab's content for the focus until it settles, the time limit passes, the focus moves outside the tab and its content, or another tab of its group is active", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const focus = TestBed.inject(TabFocusService);
    const list = new ViewTab("notes.list");
    const content = document.body.appendChild(document.createElement("div"));
    content.dataset["tabContent"] = plan.key;
    const field = content.appendChild(document.createElement("input"));
    const ask = (): void => focus.focusContent(plan);
    try {
      ask();
      field.focus();
      elements[1]?.focus();
      const kept = focus.isContentAsked(plan);
      vi.advanceTimersByTime(9_999);
      const beforeLimit = focus.isContentAsked(plan);
      vi.advanceTimersByTime(1);
      const afterLimit = focus.isContentAsked(plan);
      ask();
      document.dispatchEvent(new FocusEvent("focusin"));
      const fromDocument = focus.isContentAsked(plan);
      ask();
      elements[0]?.focus();
      const outside = focus.isContentAsked(plan);
      ask();
      focus.settleContent(list);
      focus.followActive([list, plan], plan);
      const stillAsked = focus.isContentAsked(plan);
      focus.followActive([list, plan], list);
      const otherActive = focus.isContentAsked(plan);
      ask();
      focus.settleContent(plan);

      expect([kept, beforeLimit, afterLimit, fromDocument, outside, stillAsked, otherActive]).toEqual([true, true, false, false, false, true, false]);
      expect([focus.content(), focus.isContentAsked(list)]).toEqual([null, false]);
    }
    finally {
      vi.useRealTimers();
      content.remove();
    }
  });

  it.each([
    ["pointerdown", (target: EventTarget): boolean => target.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }))],
    ["keydown", (target: EventTarget): boolean => target.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }))]
  ])("keeps a tab's request for the focus through a %s on the tab or its content, and drops it for one anywhere else", (_, press) => {
    const focus = TestBed.inject(TabFocusService);
    const content = document.body.appendChild(document.createElement("div"));
    content.dataset["tabContent"] = plan.key;
    const text = content.appendChild(document.createElement("p"));
    const outside = document.body.appendChild(document.createElement("p"));
    try {
      focus.focusContent(plan);
      press(DomFixture.present(elements[1]));
      press(text);
      const inside = focus.isContentAsked(plan);
      press(outside);
      const elsewhere = focus.isContentAsked(plan);
      focus.focusContent(plan);
      press(document);
      const fromDocument = focus.isContentAsked(plan);

      expect([inside, elsewhere, fromDocument]).toEqual([true, false, false]);
    }
    finally {
      content.remove();
      outside.remove();
    }
  });
});
