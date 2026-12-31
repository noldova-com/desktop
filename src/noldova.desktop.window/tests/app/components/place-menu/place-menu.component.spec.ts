/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Component, ErrorHandler, type Signal, type TemplateRef, signal, viewChild } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";

import { MenuTriggerDirective } from "@noldova/ui.components.angular";
import { JsonReader } from "@noldova/context.json";

import { PlaceMenuComponent } from "../../../../src/app/components/place-menu/place-menu.component";
import { BuildTokens } from "../../../../src/app/models/build-tokens";
import { CommandContribution } from "../../../../src/app/models/command-contribution";
import { MenuDeclarations } from "../../../../src/app/models/menu-declarations";
import { MenuItem } from "../../../../src/app/models/menu-item";
import type { MenuSection } from "../../../../src/app/models/menu-section";
import { CommandService } from "../../../../src/app/services/command.service";
import { MenuService } from "../../../../src/app/services/menu.service";
import { DomFixture } from "../../../fixtures/dom.fixture";
import { PreloadBridgeFixture } from "../../../fixtures/preload-bridge.fixture";

@Component({
  imports: [PlaceMenuComponent, MenuTriggerDirective],
  template: `<nol-place-menu #menu [place]="'notes.listItem'" [context]="{ week: 3 }" /><button type="button" class="opener" [nolMenuTriggerFor]="menu.menu()">Open</button>`
})
class HostComponent {
  public readonly menu: Signal<PlaceMenuComponent> = viewChild.required(PlaceMenuComponent);
}

@Component({
  imports: [PlaceMenuComponent, MenuTriggerDirective],
  template: `<nol-place-menu #menu [rows]="rows" /><button type="button" class="opener" [nolMenuTriggerFor]="menu.menu()">Open</button>`
})
class RowsHostComponent {
  public readonly rows: readonly MenuSection[] = TestBed.inject(MenuService).resolve("notes.listItem").slice(0, 1);
}

describe("PlaceMenuComponent", () => {
  let errors: unknown[];
  let reported: Promise<void>;
  let report: () => void;
  let runs: string[];

  beforeEach(() => {
    errors = [];
    reported = new Promise<void>(resolve => report = resolve);
    runs = [];
    PreloadBridgeFixture.install();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ErrorHandler, useValue: {
            handleError: (error: unknown) => {
              errors.push(error);
              report();
            }
          }
        },
        {
          provide: BuildTokens.menus, useValue: [MenuDeclarations.fromJson("notes", {
            places: [{ name: "notes.listItem", title: "Note", shows: "menu" }, { name: "notes.templates", title: "New from template", shows: "menu" }],
            groups: [
              { name: "notes.open", place: "notes.listItem", exclusive: false, items: [{ command: "notes.openNote", arguments: {} }, { submenu: "notes.templates" }] },
              { name: "notes.risky", place: "notes.listItem", exclusive: false, items: [{ command: "notes.fail", arguments: {} }, { command: "notes.locked", arguments: {} }] },
              { name: "notes.sorting", place: "notes.listItem", exclusive: true, items: [{ command: "notes.sortBy", arguments: { by: "title" } }, { command: "notes.sortBy", arguments: { by: "week" } }] },
              { name: "notes.display", place: "notes.listItem", exclusive: false, items: [{ command: "notes.wrapLines", arguments: {} }] },
              { name: "notes.fromTemplate", place: "notes.templates", exclusive: false, items: [{ command: "notes.openNote", arguments: { template: "plan" } }] },
              { name: "notes.recent", place: "notes.listItem", exclusive: false, dynamic: true },
              { name: "notes.recentTemplates", place: "notes.templates", exclusive: false, dynamic: true }
            ]
          })]
        }
      ]
    });
    TestBed.inject(CommandService).setCommands([
      new CommandContribution("notes.openNote", "Open note", "open_in_new", "Mod+Alt+O", async t => {
        runs.push(JSON.stringify(t));
        return null;
      }),
      new CommandContribution("notes.fail", "Fail", null, null, () => Promise.reject(new Error("The note is gone."))),
      new CommandContribution("notes.locked", "Locked", null, null, () => Promise.resolve(null), () => false),
      new CommandContribution("notes.sortBy", "Sort by", null, null, () => Promise.resolve(null), () => true, t => JsonReader.fromValue(t).readString("by") === "week"),
      new CommandContribution("notes.wrapLines", "Wrap lines", null, null, () => Promise.resolve(null), () => true, () => true)
    ]);
    TestBed.inject(MenuService).setActiveModules(["notes"]);
  });

  afterEach(() => PreloadBridgeFixture.remove());

  function open(fixture: ComponentFixture<HostComponent> = TestBed.createComponent(HostComponent)): HTMLElement {
    fixture.detectChanges();
    DomFixture.oneOf(DomFixture.host(fixture), ".opener", HTMLButtonElement).click();
    fixture.detectChanges();
    return DomFixture.one(document, "nol-menu[data-place='notes.listItem']");
  }

  it("shows a place's groups apart, its rows with their titles, keys and enabled state, and runs a row with the merged arguments", () => {
    const menu = open();
    const rows = [...menu.querySelectorAll<HTMLButtonElement>("button[nol-menu-item]")];

    rows[0]?.click();

    expect(rows.map(t => [t.querySelector(".nol-menu-item-label")?.textContent, t.getAttribute("aria-disabled") === "true"])).toEqual([
      ["Open note", false], ["New from template", false], ["Fail", false], ["Locked", true], ["Sort by", false], ["Sort by", false], ["Wrap lines", false]
    ]);
    expect(rows[0]?.textContent).toContain("Ctrl+Alt+O");
    expect(menu.querySelectorAll("nol-menu-separator").length).toBe(3);
    expect(runs).toEqual([JSON.stringify({ week: 3 })]);
  });

  it("draws a note among the rows and alone in a submenu that still opens, on the edge of the rows' labels, which the keys pass over", async () => {
    TestBed.inject(CommandService).setCommands([new CommandContribution("notes.wrapLines", "Wrap lines", "wrap_text", null, () => Promise.resolve(null))]);
    const menus = TestBed.inject(MenuService);
    menus.provideGroup("notes.recent", () => [MenuItem.ofNote("No older notes"), MenuItem.ofCommand("notes.wrapLines", {}, "Last")]);
    menus.provideGroup("notes.recentTemplates", () => [MenuItem.ofNote("No templates yet")]);
    const menu = open();
    const rows = DomFixture.allOf(menu, "button[nol-menu-item]", HTMLButtonElement);
    const start = (from: Element, selector: string): number => DomFixture.one(from, selector).getBoundingClientRect().left;
    const visited: (string | undefined)[] = [];
    DomFixture.present(rows[0]).focus();
    for (let step = 0; step < rows.length; step++) {
      visited.push(document.activeElement?.querySelector(".nol-menu-item-label")?.textContent);
      menu.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", keyCode: 40, bubbles: true }));
    }
    DomFixture.one(menu, "button[data-submenu='notes.templates']").click();
    await expect.poll(() => document.querySelector("nol-menu[data-place='notes.templates'] nol-menu-note")?.textContent).toBe("No templates yet");
    const nested = DomFixture.one(document, "nol-menu[data-place='notes.templates']");

    expect(rows.map(t => t.querySelector(".nol-menu-item-label")?.textContent)).toEqual(["New from template", "Wrap lines", "Last"]);
    expect(visited).toEqual(["New from template", "Wrap lines", "Last"]);
    expect(DomFixture.all(menu, "nol-menu-note").map(t => t.textContent)).toEqual(["No older notes"]);
    expect(start(menu, ".nol-menu-note-text")).toBeCloseTo(start(menu, ".nol-menu-item-label"), 0);
    expect(nested.querySelectorAll("button").length).toBe(0);
  });

  describe("when its rows change while it is open", () => {
    const note = MenuItem.ofNote("Loading…");
    const first = MenuItem.ofCommand("notes.show", { week: 1 }, "Week 1");
    const second = MenuItem.ofCommand("notes.show", { week: 2 }, "Week 2");
    const third = MenuItem.ofCommand("notes.show", { week: 3 }, "Week 3");
    const ordered = MenuItem.ofCommand("notes.show", { week: 2, view: { days: [1, 5], month: 6 } }, "Week 2");
    const reordered = MenuItem.ofCommand("notes.show", { view: { month: 6, days: [1, 5] }, week: 2 }, "Week 2");
    const items = signal<readonly MenuItem[]>([]);
    let fixture: ComponentFixture<HostComponent>;

    beforeEach(() => {
      TestBed.inject(CommandService).setCommands([new CommandContribution("notes.show", "Show", null, null, async t => {
        runs.push(JSON.stringify(t));
        return null;
      })]);
      TestBed.inject(MenuService).provideGroup("notes.recent", () => items());
      fixture = TestBed.createComponent(HostComponent);
    });

    function focus(menu: HTMLElement, label: string): void {
      DomFixture.present(DomFixture.allOf(menu, "button[nol-menu-item]", HTMLButtonElement).find(t => t.textContent.includes(label))).focus();
    }

    function show(changed: readonly MenuItem[]): void {
      items.set(changed);
      fixture.detectChanges();
    }

    function press(key: string, keyCode: number): void {
      document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key, keyCode, bubbles: true, cancelable: true }));
      fixture.detectChanges();
    }

    it.each([
      ["a leading note goes", "Week 1", [note, first, second], [first, second]],
      ["a leading note comes", "Week 2", [first, second], [note, first, second]],
      ["a note goes from between the rows", "Week 2", [first, note, second], [first, second]],
      ["the row before it goes", "Week 2", [first, second], [second]],
      ["the rows change places", "Week 1", [first, second], [second, first]],
      ["its own row moves up", "Week 2", [first, second], [second, first]],
      ["the module gives its arguments in another order", "Week 2", [first, ordered], [note, first, reordered]]
    ])("keeps the focus on the same command, which Enter runs with its own arguments, when %s", (_change, label, before, after) => {
      items.set(before);
      const menu = open(fixture);
      focus(menu, label);
      show(after);
      const focused = document.activeElement?.querySelector(".nol-menu-item-label")?.textContent;
      press("Enter", 13);

      expect(focused).toBe(label);
      expect(runs.map(t => JsonReader.parse(t).toJson()["week"])).toEqual([label === "Week 1" ? 1 : 2]);
    });

    it("gives the first row the focus when the focused command goes, and Enter runs that row with its own arguments", () => {
      items.set([first, second, third]);
      const menu = open(fixture);
      focus(menu, "Week 1");
      show([second, third]);
      const focused = document.activeElement?.querySelector(".nol-menu-item-label")?.textContent;
      press("ArrowDown", 40);
      const next = document.activeElement?.querySelector(".nol-menu-item-label")?.textContent;
      press("ArrowUp", 38);
      press("Enter", 13);

      expect([focused, next]).toEqual(["Week 2", "Week 3"]);
      expect(runs).toEqual([JSON.stringify({ week: 2 })]);
    });

    it("gives the menu the focus once only a note remains, which describes it, and Escape closes it", () => {
      items.set([first, second]);
      const menu = open(fixture);
      focus(menu, "Week 2");
      show([note]);
      const focused = document.activeElement;
      const described = menu.getAttribute("aria-describedby");
      const shown = DomFixture.one(menu, "nol-menu-note").id;
      press("Escape", 27);

      expect(focused).toBe(menu);
      expect(described).toBe(shown);
      expect(document.querySelector("nol-menu[data-place='notes.listItem']")).toBeNull();
      expect(document.activeElement).toBe(DomFixture.one(DomFixture.host(fixture), ".opener"));
    });

    it("leaves the focus where the person put it outside the menu", () => {
      items.set([first, second]);
      const menu = open(fixture);
      const field = document.body.appendChild(document.createElement("input"));
      focus(menu, "Week 1");
      field.focus();
      show([second]);
      const focused = document.activeElement;
      field.remove();

      expect(focused).toBe(field);
    });
  });

  it("marks each command's row with the module whose group added it, and the menu itself as no module's", () => {
    const menu = open();
    const owners = DomFixture.all(menu, "button[data-command]").map(t => t.getAttribute("data-press-owner"));

    expect([menu.getAttribute("data-press-owner"), [...new Set(owners)]]).toEqual(["", ["notes"]]);
  });

  it("shows a checked command as a radio row in an exclusive group and as a checkbox row elsewhere", () => {
    const rows = [...open().querySelectorAll<HTMLButtonElement>("button[nol-menu-item]")];

    expect(rows.map(t => [t.getAttribute("role"), t.getAttribute("aria-checked")])).toEqual([
      ["menuitem", null], ["menuitem", null], ["menuitem", null], ["menuitem", null], ["menuitemradio", "false"], ["menuitemradio", "true"], ["menuitemcheckbox", "true"]
    ]);
  });

  it("reports a row whose command fails", async () => {
    const menu = open();

    DomFixture.present(DomFixture.allOf(menu, "button[nol-menu-item]", HTMLButtonElement)[2]).click();
    await reported;

    expect(errors.map(t => String(t))).toEqual(["Error: The note is gone."]);
  });

  it("opens a submenu's place with the same context", () => {
    const menu = open();

    DomFixture.oneOf(menu, "button.nol-place-menu-submenu", HTMLButtonElement).click();
    const submenu = DomFixture.one(document, "nol-menu[data-place='notes.templates']");
    DomFixture.oneOf(submenu, "button[nol-menu-item]", HTMLButtonElement).click();

    expect(runs).toEqual([JSON.stringify({ week: 3, template: "plan" })]);
  });

  it("shows a row's own icon in place of its command's, in the menu and in a submenu, and its command's on a row without one", () => {
    const menus = TestBed.inject(MenuService);
    menus.provideGroup("notes.recent", () => [MenuItem.ofCommand("notes.openNote", { week: 1 }, "Week 1", "calendar_month"), MenuItem.ofCommand("notes.openNote", { week: 2 }, "Week 2")]);
    menus.provideGroup("notes.recentTemplates", () => [MenuItem.ofCommand("notes.openNote", { template: "weekly" }, "Weekly", "event_repeat")]);
    const iconOf = (root: Element, label: string): string | undefined => [...root.querySelectorAll("button[nol-menu-item]")]
      .find(t => !Object.isNull(t.getAttribute("data-command")) && t.textContent?.includes(label) === true)?.querySelector(".nol-menu-item-icon")?.textContent?.trim();

    const menu = open();
    const shown = ["Week 1", "Week 2", "Open note"].map(t => iconOf(menu, t));
    DomFixture.oneOf(menu, "button.nol-place-menu-submenu", HTMLButtonElement).click();
    const submenu = DomFixture.one(document, "nol-menu[data-place='notes.templates']");

    expect([...shown, iconOf(submenu, "Weekly"), iconOf(submenu, "Open note")]).toEqual(["calendar_month", "open_in_new", "open_in_new", "event_repeat", "open_in_new"]);
  });

  it("shows a row's count and a submenu's count after the title at the row's end in the muted text, follows a change, and keeps a row without one as it was", async () => {
    const menus = TestBed.inject(MenuService);
    const templates = signal(4);
    menus.provideGroup("notes.recent", () => [MenuItem.ofCommand("notes.openNote", { week: 1 }, "Week 1", null, "3 notes"), MenuItem.ofCommand("notes.openNote", { week: 2 }, "Week 2")]);
    menus.provideCount("notes.templates", t => `${templates()} templates in week ${String(t["week"])}`);
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    DomFixture.oneOf(DomFixture.host(fixture), ".opener", HTMLButtonElement).click();
    fixture.detectChanges();
    const menu = DomFixture.one(document, "nol-menu[data-place='notes.listItem']");
    const row = (label: string): HTMLButtonElement => DomFixture.present([...menu.querySelectorAll<HTMLButtonElement>("button[nol-menu-item]")]
      .find(t => t.querySelector(".nol-menu-item-label")?.textContent === label));
    const countOf = (label: string): string | null => row(label).querySelector(".nol-menu-item-value")?.textContent ?? null;
    const counted = row("Week 1");
    const value = DomFixture.one(counted, ".nol-menu-item-value");
    const label = DomFixture.one(counted, ".nol-menu-item-label").getBoundingClientRect();
    const box = value.getBoundingClientRect();
    const end = counted.getBoundingClientRect();
    const plain = row("Week 2").getBoundingClientRect();
    const probe = document.body.appendChild(document.createElement("div"));
    probe.style.color = "var(--nol-text-muted)";
    const muted = getComputedStyle(probe).color;
    probe.remove();
    const first = [countOf("Week 1"), countOf("Week 2"), countOf("New from template")];

    templates.set(5);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(first).toEqual(["3 notes", null, "4 templates in week 3"]);
    expect(countOf("New from template")).toBe("5 templates in week 3");
    expect(box.left).toBeGreaterThanOrEqual(label.right);
    expect(box.right).toBeLessThanOrEqual(end.right);
    expect(getComputedStyle(value).color).toBe(muted);
    expect([plain.height, plain.width]).toEqual([end.height, end.width]);
  });

  it("shows the rows it is given instead of resolving a place", () => {
    const fixture = TestBed.createComponent(RowsHostComponent);
    fixture.detectChanges();
    DomFixture.oneOf(DomFixture.host(fixture), ".opener", HTMLButtonElement).click();
    fixture.detectChanges();
    const rows = [...document.querySelectorAll<HTMLButtonElement>("nol-menu[data-place=''] button[nol-menu-item]")];

    expect(rows.map(t => t.querySelector(".nol-menu-item-label")?.textContent)).toEqual(["Open note", "New from template"]);
  });

  it("exposes its menu as a template", () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();

    const template: TemplateRef<unknown> = fixture.componentInstance.menu().menu();

    expect(template).toBeDefined();
  });
});
