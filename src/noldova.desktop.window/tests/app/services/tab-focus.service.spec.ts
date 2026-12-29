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
import { AutomaticFocusService } from "../../../src/app/services/automatic-focus.service";
import { TabFocusService } from "../../../src/app/services/tab-focus.service";
import { DomFixture } from "../../fixtures/dom.fixture";
import { PageFocusFixture } from "../../fixtures/page-focus.fixture";

class PressCase {
  public readonly name: string;
  private readonly options: KeyboardEventInit;

  public constructor(name: string, options: KeyboardEventInit) {
    this.name = name;
    this.options = options;
  }

  public press(target: EventTarget): boolean {
    return target.dispatchEvent(this.name === "keydown" ? new KeyboardEvent(this.name, this.options) : new PointerEvent(this.name, this.options));
  }
}

class PlaceFixture {
  private readonly host: HTMLElement;

  public readonly start: HTMLElement;
  public readonly field: HTMLElement;
  public readonly guest: HTMLElement;
  public readonly row: HTMLElement;

  private constructor(host: HTMLElement) {
    this.host = host;
    this.start = DomFixture.oneOf(host, ".start", HTMLElement);
    this.field = DomFixture.oneOf(host, ".field", HTMLElement);
    this.guest = DomFixture.oneOf(host, ".nol-web-view-guest", HTMLElement);
    this.row = DomFixture.oneOf(host, ".row", HTMLElement);
  }

  public static show(): PlaceFixture {
    const host = document.body.appendChild(document.createElement("div"));
    host.innerHTML = "<button class=\"start\"></button><input class=\"field\"><div class=\"nol-web-view-guest\" tabindex=\"0\"></div><div class=\"cdk-overlay-container\"><button class=\"row\"></button></div>";
    return new PlaceFixture(host);
  }

  public press(target: HTMLElement): void {
    target.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }));
  }

  public remove(): void {
    this.host.remove();
  }
}

class PlaceCase {
  public readonly name: string;
  public readonly moves: boolean;
  public readonly act: (place: PlaceFixture) => void;

  public constructor(name: string, moves: boolean, act: (place: PlaceFixture) => void) {
    this.name = name;
    this.moves = moves;
    this.act = act;
  }
}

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

  it.each([
    new PlaceCase("nothing happened", true, () => undefined),
    new PlaceCase("the focus went back from an overlay that closed", true, t => t.field.focus()),
    new PlaceCase("the person pressed a key and stayed where they were", true, t => t.press(t.start)),
    new PlaceCase("the person pressed in another place, and the focus was lost", true, t => {
      t.press(t.field);
      t.start.blur();
    }),
    new PlaceCase("the person answered in an overlay that closed", true, t => {
      t.press(t.row);
      t.field.focus();
    }),
    new PlaceCase("the person pressed and moved to another field", false, t => {
      t.press(t.field);
      t.field.focus();
    }),
    new PlaceCase("the person went into a web view, whose presses don't reach the window", false, t => t.guest.focus()),
    new PlaceCase("an overlay has the focus", false, t => t.row.focus())
  ])("after a wait, moves the focus as asked or leaves it where it is: $name", testCase => {
    const place = PlaceFixture.show();
    try {
      place.start.focus();
      const moveIfUnmoved = TestBed.inject(TabFocusService).watchPlace();
      let moves = 0;

      testCase.act(place);
      moveIfUnmoved(() => {
        moves += 1;
      });
      TestBed.tick();

      expect(moves).toBe(testCase.moves ? 1 : 0);
    }
    finally {
      place.remove();
    }
  });

  it("moves the focus after a wait once the element the person moved to is gone, and out of a web view a menu gave it back to", () => {
    const place = PlaceFixture.show();
    try {
      const service = TestBed.inject(TabFocusService);
      const moves: string[] = [];
      place.start.focus();
      const afterPress = service.watchPlace();
      place.press(place.field);
      place.field.focus();
      afterPress(() => moves.push("gone"));
      const before = [...moves];
      place.field.remove();
      TestBed.tick();
      place.row.focus();
      const afterMenu = service.watchPlace();
      place.guest.focus();
      afterMenu(() => moves.push("menu"));
      TestBed.tick();

      expect([before, moves]).toEqual([[], ["gone", "menu"]]);
    }
    finally {
      place.remove();
    }
  });

  it.each([
    new PlaceCase("the menu gave the focus back and nothing else happened", true, t => t.start.focus()),
    new PlaceCase("the menu gave the focus back to a web view", true, t => t.guest.focus()),
    new PlaceCase("the person pressed a key where the menu gave the focus back", true, t => {
      t.start.focus();
      t.press(t.start);
    }),
    new PlaceCase("the person then pressed and moved to another field", false, t => {
      t.start.focus();
      t.press(t.field);
      t.field.focus();
    }),
    new PlaceCase("the person then went into a web view", false, t => {
      t.start.focus();
      t.guest.focus();
    }),
    new PlaceCase("the menu lost the focus, and the person pressed and moved to a field", false, t => {
      t.row.blur();
      t.press(t.field);
      t.field.focus();
    })
  ])("after a wait that began in a menu, moves the focus as asked or leaves it where it is, all before the next render: $name", testCase => {
    const place = PlaceFixture.show();
    try {
      place.row.focus();
      const moveIfUnmoved = TestBed.inject(TabFocusService).watchPlace();
      const moves: string[] = [];
      testCase.act(place);
      TestBed.tick();
      moveIfUnmoved(() => moves.push("moved"));
      TestBed.tick();

      expect(moves).toEqual(testCase.moves ? ["moved"] : []);
    }
    finally {
      place.remove();
    }
  });

  it("leaves the focus in a web view the person went into after a menu gave it back to another place", () => {
    const place = PlaceFixture.show();
    try {
      place.row.focus();
      const moveIfUnmoved = TestBed.inject(TabFocusService).watchPlace();
      const moves: string[] = [];
      place.start.focus();
      TestBed.tick();
      place.guest.focus();
      moveIfUnmoved(() => moves.push("moved"));
      TestBed.tick();

      expect([moves, document.activeElement]).toEqual([[], place.guest]);
    }
    finally {
      place.remove();
    }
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
    const noted = PageFocusFixture.note(plan);
    const { page, field } = noted;
    const from = DomFixture.present(elements[0]);
    try {
      const before = document.activeElement;
      focus.focusPage(plan);
      const pending = document.activeElement;
      TestBed.tick();
      const restored = [before, pending, document.activeElement];
      page.inert = true;
      const inert = noted.showFrom(from);
      page.inert = false;
      field.disabled = true;
      const disabled = noted.showFrom(from);
      field.disabled = false;
      page.remove();
      const outside = noted.showFrom(from);
      document.body.append(page);
      field.remove();
      const removed = noted.showFrom(from);
      page.append(field);
      const back = noted.showFrom(from);

      expect(restored).toEqual([document.body, document.body, field]);
      expect([inert, disabled, outside, removed, back]).toEqual([elements[1], elements[1], elements[1], elements[1], field]);
    }
    finally {
      noted.remove();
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

  describe("a tab whose page shows a web view", () => {
    let content: HTMLElement;
    let view: HTMLElement;
    let focus: TabFocusService;

    beforeEach(() => {
      content = document.body.appendChild(document.createElement("div"));
      content.dataset["tabContent"] = plan.key;
      view = content.appendChild(document.createElement("div"));
      view.className = "nol-web-view-guest";
      view.tabIndex = -1;
      focus = TestBed.inject(TabFocusService);
    });

    afterEach(() => {
      vi.restoreAllMocks();
      content.remove();
    });

    function showTab(): void {
      elements[0]?.focus();
      focus.focusPage(plan);
      TestBed.tick();
    }

    it("gives the view the focus when nothing in the page had it yet, the element that last had it otherwise, and the tab while the view is hidden", () => {
      showTab();
      const first = document.activeElement;
      view.style.visibility = "hidden";
      showTab();
      const hidden = document.activeElement;
      const field = content.appendChild(document.createElement("input"));
      view.style.visibility = "";
      focus.notePage(plan, content, field);
      showTab();

      expect([first, hidden, document.activeElement]).toEqual([view, elements[1], field]);
    });

    it("takes the view the page shows and not a hidden one that keeps painting for an agent, also when that one had the focus last", () => {
      const frame = document.createElement("div");
      frame.className = "nol-web-view nol-web-view-behind";
      const hidden = frame.appendChild(document.createElement("div"));
      hidden.className = "nol-web-view-guest";
      hidden.tabIndex = -1;
      content.prepend(frame);
      showTab();
      const first = document.activeElement;
      focus.notePage(plan, content, hidden);
      showTab();
      const last = document.activeElement;
      view.remove();
      showTab();
      const alone = document.activeElement;
      frame.className = "nol-web-view";
      showTab();

      expect([first, last, alone, document.activeElement]).toEqual([view, view, elements[1], hidden]);
    });

    it("moves the focus on from the tab into a view that shows later, for a module only as an automatic focus, and leaves another tab's view alone", () => {
      const automatic = TestBed.inject(AutomaticFocusService);
      const moves: boolean[] = [];
      view.addEventListener("focusin", () => moves.push(automatic.isRunning));
      view.style.visibility = "hidden";
      showTab();
      view.style.visibility = "";
      focus.enterView(new ViewTab("notes.list"), view);
      const other = document.activeElement;
      focus.enterView(plan, view);
      const entered = document.activeElement;
      view.style.visibility = "hidden";
      view.blur();
      focus.focusIfLostForModule(plan);
      TestBed.tick();
      view.style.visibility = "";
      focus.enterView(plan, view);

      expect([other, entered, document.activeElement, moves]).toEqual([elements[1], view, view, [false, true]]);
    });

    it("leaves the focus where it is when the view shows after the person pressed a key or the pointer, moved the focus, or 10 seconds passed", () => {
      const showLate = (meanwhile: () => void): Element | null => {
        view.style.visibility = "hidden";
        showTab();
        meanwhile();
        view.style.visibility = "";
        focus.enterView(plan, view);
        return document.activeElement;
      };
      const keyed = showLate(() => elements[1]?.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true })));
      const pressed = showLate(() => elements[1]?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })));
      const moved = showLate(() => elements[0]?.focus());
      const lost = showLate(() => elements[1]?.blur());
      const late = showLate(() => {
        const now = performance.now();
        vi.spyOn(performance, "now").mockReturnValue(now + 10_001);
      });

      expect([keyed, pressed, moved, lost, late]).toEqual([elements[1], elements[1], elements[0], document.body, elements[1]]);
    });

    it("still moves the focus into a view that shows later once the tab gets the focus again, as when the person comes back to the window, and moves none while the document had no focused element", () => {
      view.style.visibility = "hidden";
      showTab();
      elements[1]?.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
      view.style.visibility = "";
      focus.enterView(plan, view);
      const again = document.activeElement;
      view.style.visibility = "hidden";
      elements[0]?.focus();
      focus.focusPage(plan);
      const active = vi.spyOn(document, "activeElement", "get").mockReturnValue(null);
      TestBed.tick();
      active.mockRestore();
      view.style.visibility = "";
      focus.enterView(plan, view);

      expect([again, document.activeElement]).toEqual([view, elements[1]]);
    });
  });

  it("marks only the focus it moves for a module as automatic, into the page of the tab that shows once a module closed another and into content a module asked for", () => {
    const focus = TestBed.inject(TabFocusService);
    const automatic = TestBed.inject(AutomaticFocusService);
    const noted = PageFocusFixture.note(plan);
    const moves: boolean[] = [];
    noted.field.addEventListener("focusin", () => moves.push(automatic.isRunning));
    const enter = (): boolean => {
      moves.push(automatic.isRunning);
      return false;
    };
    try {
      elements[0]?.focus();
      focus.focusIfLostForModule(plan);
      TestBed.tick();
      const kept = document.activeElement;
      elements[0]?.blur();
      focus.focusIfLost(plan);
      TestBed.tick();
      noted.field.blur();
      focus.focusIfLostForModule(plan);
      TestBed.tick();
      focus.focusContentForModule(plan);
      const forModule = focus.enterContent(enter);
      focus.focusContent(plan);
      focus.enterContent(enter);

      expect([kept, forModule, automatic.isRunning]).toEqual([elements[0], false, false]);
      expect(moves).toEqual([false, true, true, false]);
    }
    finally {
      noted.remove();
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

  it.each([new PressCase("pointerdown", { bubbles: true }), new PressCase("keydown", { key: "a", bubbles: true })])("keeps a tab's request for the focus through a $name on the tab or its content, and drops it for one anywhere else", testCase => {
    const focus = TestBed.inject(TabFocusService);
    const content = document.body.appendChild(document.createElement("div"));
    content.dataset["tabContent"] = plan.key;
    const text = content.appendChild(document.createElement("p"));
    const outside = document.body.appendChild(document.createElement("p"));
    try {
      focus.focusContent(plan);
      testCase.press(DomFixture.present(elements[1]));
      testCase.press(text);
      const inside = focus.isContentAsked(plan);
      testCase.press(outside);
      const elsewhere = focus.isContentAsked(plan);
      focus.focusContent(plan);
      testCase.press(document);
      const fromDocument = focus.isContentAsked(plan);

      expect([inside, elsewhere, fromDocument]).toEqual([true, false, false]);
    }
    finally {
      content.remove();
      outside.remove();
    }
  });
});
