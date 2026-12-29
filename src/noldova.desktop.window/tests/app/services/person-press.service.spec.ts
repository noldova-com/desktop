/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ApplicationRef, Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { MenuComponent, MenuItemComponent, MenuTriggerDirective } from "@noldova/ui.components.angular";
import { userEvent } from "vitest/browser";

import "@noldova/context.core";

import { PersonPressService } from "../../../src/app/services/person-press.service";
import { DomFixture } from "../../fixtures/dom.fixture";

@Component({
  imports: [MenuComponent, MenuItemComponent, MenuTriggerDirective],
  template: `
    <div data-part-owner="notes">
      <button type="button" class="notes">Notes</button>
      <input class="field" type="text">
      <div data-press-owner=""><button type="button" class="shell">Toolbar</button></div>
      <div data-press-owner="tasks"><button type="button" class="tasks">Tasks</button></div>
      <button type="button" class="opener" [nolMenuTriggerFor]="menu">More</button>
      <ng-template #menu>
        <nol-menu>
          <button nol-menu-item class="row" label="Paste"></button>
          <button nol-menu-item class="nested" label="More" [nolMenuTriggerFor]="inner"></button>
        </nol-menu>
      </ng-template>
      <ng-template #inner>
        <nol-menu><button nol-menu-item class="inner-row" label="Paste as text"></button></nol-menu>
      </ng-template>
    </div>
    <button type="button" class="outside">Outside</button>`
})
class PartsComponent {
}

describe("PersonPressService", () => {
  let presses: PersonPressService;
  let host: HTMLElement;

  beforeEach(() => {
    presses = TestBed.inject(PersonPressService);
    const fixture = TestBed.createComponent(PartsComponent);
    fixture.detectChanges();
    host = DomFixture.host(fixture);
  });

  afterEach(() => vi.restoreAllMocks());

  function one(selector: string): HTMLElement {
    return DomFixture.one(document.body, selector);
  }

  function taken(): readonly string[] {
    return ["notes", "tasks"].filter(t => presses.take(t));
  }

  for (const [selector, owners] of [[".notes", ["notes"]], [".field", ["notes"]], [".shell", []], [".tasks", ["tasks"]], [".outside", []]] as const)
    it(`gives a click on ${selector} to ${owners.join() || "no module"}, once`, async () => {
      await userEvent.click(one(selector));

      expect([taken(), taken()]).toEqual([owners, []]);
    });

  it("gives a row of a module's menu, and of its submenu, to the module whose button opened it, by click and by key", async () => {
    const press = async (selector: string, act: (row: HTMLElement) => Promise<void>): Promise<readonly string[]> => {
      await userEvent.click(one(".opener"));
      if (selector === ".inner-row")
        await userEvent.click(one(".nested"));
      const row = one(selector);
      presses.note(null);
      await act(row);
      return taken();
    };
    const enter = async (row: HTMLElement): Promise<void> => {
      row.focus();
      await userEvent.keyboard("{Enter}");
    };

    expect([await press(".row", t => userEvent.click(t)), await press(".row", enter), await press(".inner-row", t => userEvent.click(t))]).toEqual([["notes"], ["notes"], ["notes"]]);
  });

  it("gives a row to its module when the press comes before the page has written which button opened the menu", async () => {
    const menu = host.appendChild(document.createElement("nol-menu"));
    menu.id = "early";
    menu.innerHTML = `<button type="button" class="early-row">Paste</button>`;
    const written = vi.spyOn(TestBed.inject(ApplicationRef), "tick").mockImplementation(() => one(".opener").setAttribute("aria-controls", "early"));

    await userEvent.click(one(".early-row"));
    const byClick = taken();
    one(".opener").removeAttribute("aria-controls");
    one(".early-row").focus();
    await userEvent.keyboard("{Enter}");

    expect([byClick, taken()]).toEqual([["notes"], ["notes"]]);
    expect(written).toHaveBeenCalled();
  });

  it("gives a press that lands on no element to no module, and ends the press before it", async () => {
    presses.note("notes");
    vi.spyOn(MouseEvent.prototype, "composedPath").mockReturnValue([document, window]);

    await userEvent.click(one(".tasks"));

    expect(taken()).toEqual([]);
  });

  it("knows no module for a menu that no open trigger names", () => {
    const menu = host.appendChild(document.createElement("nol-menu"));
    menu.id = "stray";
    const row = menu.appendChild(document.createElement("button"));
    const unowned = presses.ownerOf(row);
    row.setAttribute("aria-controls", "stray");

    expect([unowned, presses.ownerOf(row), presses.ownerOf(document.body)]).toEqual([null, null, null]);
  });

  it("counts Enter and Space on a button once, though each also clicks it, and a click made without a key or a pointer", async () => {
    const counted: (readonly string[])[] = [];
    for (const key of ["{Enter}", " "]) {
      const press = vi.fn(() => counted.push(taken()));
      one(".notes").addEventListener("keydown", press, { once: true });
      one(".notes").focus();
      await userEvent.keyboard(key);
      counted.push(taken());
    }

    expect(counted).toEqual([["notes"], [], ["notes"], []]);
  });

  it("counts a held Enter or Space once until its release, though each repeat clicks the button again, and the next press again", async () => {
    const counted: (readonly string[])[] = [];
    const clicked = vi.fn(() => counted.push(taken()));
    one(".notes").addEventListener("click", clicked);
    one(".notes").focus();
    await userEvent.keyboard("{Enter>4/}");
    const clicks = clicked.mock.calls.length;
    counted.push(taken());
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard("{ >4/}");
    await userEvent.click(one(".notes"));

    expect(clicks).toBeGreaterThan(1);
    expect(counted.map(t => t.join())).toEqual(["notes", ...Array.from({ length: clicks }, () => ""), "notes", "notes", "notes"]);
  });

  it("finds the owner of a menu, and of its submenu, that stand in another document", () => {
    const frame = document.createElement("iframe");
    host.append(frame);
    const layer = frame.contentDocument;
    if (layer === null)
      throw new Error("The frame has no document.");
    one(".opener").setAttribute("aria-controls", "outer");
    const menus = document.createElement("div");
    layer.body.append(menus);
    menus.innerHTML = `<nol-menu id="outer"><button class="nested" aria-controls="inner"></button></nol-menu><nol-menu id="inner"><button class="inner-row"></button></nol-menu>`;

    expect([".nested", ".inner-row"].map(t => presses.ownerOf(DomFixture.one(menus, t)))).toEqual(["notes", "notes"]);
  });

  it("counts no typed letter, no Enter or Space in a field, no arrow or modifier, and nothing a script raises", async () => {
    one(".field").focus();
    await userEvent.keyboard("a {Enter}{ArrowLeft}{Control}");
    const typed = taken();
    one(".notes").click();
    one(".notes").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    one(".notes").dispatchEvent(new KeyboardEvent("keydown", { key: "v", ctrlKey: true, bubbles: true }));

    expect([typed, taken()]).toEqual([[], []]);
  });

  it("keeps a press while the person types on, and counts a shortcut and a function key in a field", async () => {
    await userEvent.click(one(".tasks"));
    one(".field").focus();
    await userEvent.keyboard("a");
    const kept = taken();
    await userEvent.keyboard("{Control>}{Shift>}y{/Shift}{/Control}");
    const shortcut = taken();
    await userEvent.keyboard("{F9}");

    expect([kept, shortcut, taken()]).toEqual([["tasks"], ["notes"], ["notes"]]);
  });

  it("keeps a press while the person types in another module's field, Enter and Space included, and ends it with a click there", async () => {
    const other = document.createElement("input");
    one(".tasks").after(other);
    await userEvent.click(one(".notes"));
    other.focus();
    await userEvent.keyboard("a {Enter}");
    const typed = taken();
    await userEvent.click(one(".notes"));
    await userEvent.click(other);

    expect([typed, taken()]).toEqual([["notes"], ["tasks"]]);
  });

  it("forgets a press when the person presses elsewhere, and after 5 seconds", async () => {
    let now = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    await userEvent.click(one(".notes"));
    await userEvent.click(one(".tasks"));
    const elsewhere = presses.take("notes");
    now += 5000;
    const inTime = presses.take("tasks");
    presses.noteCommand("notes.paste");
    now += 5001;
    const late = presses.take("notes");
    presses.noteCommand("paste");

    expect([elsewhere, inTime, late, taken()]).toEqual([false, true, false, []]);
  });
});
