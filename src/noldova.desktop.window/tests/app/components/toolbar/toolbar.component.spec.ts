/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Component, ErrorHandler, type WritableSignal, signal } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";

import { userEvent } from "vitest/browser";

import { ToolbarComponent } from "../../../../src/app/components/toolbar/toolbar.component";
import { MenuCheck } from "../../../../src/app/enums/menu-check";
import { BuildTokens } from "../../../../src/app/models/build-tokens";
import { CommandContribution } from "../../../../src/app/models/command-contribution";
import { CommandRow } from "../../../../src/app/models/command-row";
import { MenuDeclarations } from "../../../../src/app/models/menu-declarations";
import { MenuSection } from "../../../../src/app/models/menu-section";
import { SubmenuRow } from "../../../../src/app/models/submenu-row";
import { Toolbar } from "../../../../src/app/models/toolbar";
import { CommandService } from "../../../../src/app/services/command.service";
import { EditTargetService } from "../../../../src/app/services/edit-target.service";
import { MenuService } from "../../../../src/app/services/menu.service";
import { ToolbarDragService } from "../../../../src/app/services/toolbar-drag.service";
import { PreloadBridgeFixture } from "../../../fixtures/preload-bridge.fixture";
import { EditTargetFixture } from "../../../fixtures/edit-target.fixture";
import { TooltipFixture } from "../../../fixtures/tooltip.fixture";
import { DomFixture } from "../../../fixtures/dom.fixture";

@Component({
  imports: [ToolbarComponent],
  template: `<div class="frame" [attr.dir]="direction()" [style.width.px]="width()"><nol-toolbar [toolbar]="toolbar()" [bandId]="bandId()" /></div>`
})
class HostComponent {
  public readonly width: WritableSignal<number> = signal(1000);
  public readonly direction: WritableSignal<string> = signal("ltr");
  public readonly toolbar: WritableSignal<Toolbar> = signal(new Toolbar("notes.main", "Main", []));
  public readonly bandId: WritableSignal<string | null> = signal(null);
}

describe("ToolbarComponent", () => {
  const row = (command: string, title: string, key: string | null = null, isEnabled: boolean = true, check: MenuCheck = MenuCheck.None, isChecked: boolean = false): CommandRow =>
    new CommandRow(command, { by: "title" }, title, "sticky_note_2", key, isEnabled, check, isChecked, null, "notes");
  const sections = [
    new MenuSection("notes.create", [row("notes.newNote", "New note", "Ctrl+N"), row("notes.locked", "Locked", null, false)]),
    new MenuSection("notes.display", [row("notes.wrap", "Wrap", null, true, MenuCheck.Checkbox, true)]),
    new MenuSection("notes.more", [new SubmenuRow("notes.templates", "Templates", "note_add")])
  ];
  const dragging: WritableSignal<string | null> = signal(null);
  const begin = vi.fn();
  let fixture: ComponentFixture<HostComponent>;
  let element: HTMLElement;
  let errors: unknown[];
  let runs: string[];
  let reported: Promise<void>;
  let report: () => void;
  let style: HTMLStyleElement;

  beforeEach(() => {
    errors = [];
    runs = [];
    reported = new Promise<void>(resolve => report = resolve);
    dragging.set(null);
    begin.mockClear();
    PreloadBridgeFixture.install();
    TestBed.configureTestingModule({
      providers: [
        { provide: ToolbarDragService, useValue: { dragging, begin } },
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
            places: [{ name: "notes.templates", title: "Templates", shows: "menu" }],
            groups: [{ name: "notes.fromTemplate", place: "notes.templates", exclusive: false, items: [{ command: "notes.newNote", arguments: {} }] }]
          })]
        }
      ]
    });
    TestBed.inject(CommandService).setCommands([
      new CommandContribution("notes.newNote", "New note", null, null, async t => {
        runs.push(JSON.stringify(t));
        return null;
      }),
      new CommandContribution("notes.locked", "Locked", null, null, () => Promise.resolve(null), () => false),
      new CommandContribution("notes.wrap", "Wrap", null, null, () => Promise.reject(new Error("No wrap.")))
    ]);
    TestBed.inject(MenuService).setActiveModules(["notes"]);
    style = document.createElement("style");
    style.textContent = "nol-toolbar button[nol-toolbar-button] { display: inline-block; width: 30px; height: 20px; padding: 0; overflow: hidden; }";
    document.head.append(style);
    fixture = TestBed.createComponent(HostComponent);
    element = DomFixture.host(fixture);
  });

  afterEach(() => {
    style.remove();
    PreloadBridgeFixture.remove();
  });

  async function showAsync(width: number): Promise<void> {
    fixture.componentInstance.width.set(width);
    fixture.componentInstance.toolbar.set(new Toolbar("notes.main", "Main", sections));
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const items = (): readonly HTMLButtonElement[] => [...element.querySelectorAll<HTMLButtonElement>("button.nol-toolbar-item")];
  const identity = (item: HTMLElement): string => item.dataset["command"] ?? item.dataset["submenu"] ?? "overflow";

  it("shows each section's items apart by separators, with their pressed and unavailable state", async () => {
    await showAsync(1000);

    expect(items().map(identity)).toEqual(["notes.newNote", "notes.locked", "notes.wrap", "notes.templates"]);
    expect(element.querySelectorAll(".nol-toolbar-content > .nol-toolbar-separator[role=separator]").length).toBe(2);
    expect(element.querySelector(".nol-toolbar-overflow")).toBeNull();
    expect(items().map(t => [t.getAttribute("aria-pressed"), t.getAttribute("aria-disabled")])).toEqual([[null, null], [null, "true"], ["true", null], [null, null]]);
    expect(element.querySelector(".nol-toolbar-content")?.getAttribute("aria-label")).toBe("Main");
    expect(element.querySelector("nol-toolbar")?.getAttribute("data-toolbar")).toBe("notes.main");
  });

  it("marks each command's button with the module whose group added it, and the rest of the toolbar as no module's", async () => {
    await showAsync(1000);
    const toolbar = DomFixture.one(element, "nol-toolbar");

    expect([toolbar.getAttribute("data-press-owner"), DomFixture.all(toolbar, "button[data-command]").map(t => t.getAttribute("data-press-owner"))]).toEqual(["", ["notes", "notes", "notes"]]);
  });

  it("leaves a paste to the field or web view that had the focus when one of its buttons is clicked", async () => {
    await showAsync(1000);
    const edits = TestBed.inject(EditTargetService);
    const page = EditTargetFixture.create();
    const targets: (HTMLElement | null)[] = [];
    try {
      for (const selector of [".field", ".guest"]) {
        page.find(selector, HTMLElement).focus();
        await userEvent.click(DomFixture.one(element, "[data-command='notes.newNote']"));
        targets.push(edits.pasteTarget());
      }
      expect(targets).toEqual([page.find(".field", HTMLElement), page.find(".guest", HTMLElement)]);
    }
    finally {
      page.remove();
    }
  });

  it("runs the command of an available item with its arguments, not an unavailable one, and reports a failure", async () => {
    await showAsync(1000);

    items()[0]?.click();
    items()[1]?.click();
    items()[2]?.click();
    await reported;

    expect(runs).toEqual([JSON.stringify({ by: "title" })]);
    expect(errors.map(t => String(t))).toEqual(["Error: No wrap."]);
  });

  it("lays its items out as wide as it measured them, dropdowns included, so its last item is not clipped", async () => {
    const tokens = document.createElement("style");
    tokens.textContent = "nol-toolbar { --nol-border-width: 1px; }";
    document.head.append(tokens);
    await showAsync(1000);
    const edges = (container: string, selector: string): number[] => {
      const origin = DomFixture.one(element, container).getBoundingClientRect().left;
      return [...element.querySelectorAll(selector)].map(t => t.getBoundingClientRect().right - origin);
    };
    const shown = edges(".nol-toolbar-content", ".nol-toolbar-section");
    const measured = edges(".nol-toolbar-ghost", ".nol-toolbar-ghost-section");
    tokens.remove();

    expect(shown).toEqual(measured);
  });

  it("opens the place of a submenu item as a dropdown", async () => {
    await showAsync(1000);

    items()[3]?.click();
    fixture.detectChanges();

    expect(document.querySelector("nol-menu[data-place='notes.templates'] button[nol-menu-item]")).not.toBeNull();
  });

  it("shows a submenu item's full title below it while its label is cut short", async () => {
    await showAsync(1000);
    const submenu = DomFixture.present(items()[3]);
    submenu.style.display = "inline-flex";

    await TooltipFixture.expectTooltipAsync(submenu, "Templates", t => expect(t.getBoundingClientRect().top).toBeGreaterThanOrEqual(submenu.getBoundingClientRect().bottom));
  });

  it("moves the sections that do not fit into a menu behind a More actions item", async () => {
    await showAsync(100);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(element.querySelector(".nol-toolbar-overflow")).not.toBeNull();
    });

    expect(items().map(identity)).toEqual(["notes.newNote", "notes.locked", "overflow"]);
    DomFixture.oneOf(element, ".nol-toolbar-overflow", HTMLButtonElement).click();
    fixture.detectChanges();
    const labels = [...document.querySelectorAll<HTMLElement>("nol-menu button[nol-menu-item] .nol-menu-item-label")].map(t => t.textContent);

    expect(labels).toEqual(["Wrap", "Templates"]);
  });

  it("takes the items back out of the menu when the toolbar grows", async () => {
    await showAsync(100);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(element.querySelector(".nol-toolbar-overflow")).not.toBeNull();
    });

    fixture.componentInstance.width.set(1000);

    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(element.querySelector(".nol-toolbar-overflow")).toBeNull();
    });
  });

  it("moves the focus to More actions when a resize puts the focused item into the menu, and leaves it alone otherwise", async () => {
    await showAsync(1000);
    items()[0]?.focus();

    fixture.componentInstance.width.set(100);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(element.querySelector(".nol-toolbar-overflow")).not.toBeNull();
    });
    expect(document.activeElement).toBe(items()[0]);

    fixture.componentInstance.width.set(1000);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(element.querySelector(".nol-toolbar-overflow")).toBeNull();
    });
    items()[2]?.focus();
    fixture.componentInstance.width.set(100);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(document.activeElement).toBe(element.querySelector(".nol-toolbar-overflow"));
    });
  });

  it("fits the same items as wide in right-to-left as in left-to-right, and leaves a focus outside it alone", async () => {
    const outside = document.body.appendChild(document.createElement("button"));
    const shownAsync = async (direction: string): Promise<readonly unknown[]> => {
      fixture.componentInstance.direction.set(direction);
      await showAsync(100);
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(element.querySelector(".nol-toolbar-overflow")).not.toBeNull();
      });
      return [items().map(identity), element.querySelector<HTMLElement>("nol-toolbar")?.style.flexBasis];
    };
    try {
      const leftToRight = await shownAsync("ltr");
      outside.focus();
      const rightToLeft = await shownAsync("rtl");

      expect(rightToLeft).toEqual(leftToRight);
      expect(document.activeElement).toBe(outside);
    }
    finally {
      outside.remove();
    }
  });

  it("names its grip, keeps it out of the tab order and opens the toolbar's menu from a click or, from any item, the Menu key or Shift+F10", async () => {
    await showAsync(1000);
    const grip = DomFixture.oneOf(element, ".nol-toolbar-grip", HTMLButtonElement);
    const rowsOf = (): readonly (string | null)[] => [...document.querySelectorAll("nol-menu[data-place='desktop.toolbar'] button[nol-menu-item] .nol-menu-item-label")].map(t => t.textContent);

    expect([grip.tagName, grip.getAttribute("aria-label"), grip.tabIndex]).toEqual(["BUTTON", "Move toolbar", -1]);
    expect(grip.querySelectorAll(".nol-toolbar-dot").length).toBe(3);
    items()[0]?.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }));
    items()[0]?.dispatchEvent(new KeyboardEvent("keydown", { key: "F10", bubbles: true }));
    fixture.detectChanges();
    expect(rowsOf()).toEqual([]);

    const outer = vi.fn();
    element.addEventListener("keydown", outer);
    items()[0]?.dispatchEvent(new KeyboardEvent("keydown", { key: "ContextMenu", bubbles: true }));
    fixture.detectChanges();
    expect(outer).toHaveBeenCalledTimes(0);
    expect(rowsOf()).toEqual(["Move left", "Move right", "Move to the row above", "Move to the row below", "Hide toolbar"]);
    expect(document.activeElement?.closest("nol-menu[data-place='desktop.toolbar']")).not.toBeNull();
  });

  it("opens the toolbar's menu from a context click or the keyboard's context menu event on it, without letting the band's menu open too", async () => {
    await showAsync(1000);
    const outer = vi.fn();
    element.addEventListener("contextmenu", outer);
    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });

    items()[0]?.dispatchEvent(event);
    fixture.detectChanges();

    expect(event.defaultPrevented).toBe(true);
    expect(outer).not.toHaveBeenCalled();
    expect(document.querySelectorAll("nol-menu[data-place='desktop.toolbar'] button[nol-menu-item]").length).toBe(5);
    expect(document.activeElement?.closest("nol-menu[data-place='desktop.toolbar']")).not.toBeNull();
  });

  it("opens the toolbar's menu from a click on its grip", async () => {
    await showAsync(1000);

    element.querySelector<HTMLButtonElement>(".nol-toolbar-grip")?.click();
    fixture.detectChanges();

    expect(document.querySelectorAll("nol-menu[data-place='desktop.toolbar'] button[nol-menu-item]").length).toBe(5);
  });

  it("gives its menu the toolbar's name, and the band it stands in when it has one", async () => {
    const resolve = vi.spyOn(TestBed.inject(MenuService), "resolve");
    await showAsync(1000);
    element.querySelector<HTMLButtonElement>(".nol-toolbar-grip")?.click();
    fixture.detectChanges();
    const outside = resolve.mock.calls.filter(t => t[0] === "desktop.toolbar").at(-1)?.[1];
    fixture.componentInstance.bandId.set("band-1");
    fixture.detectChanges();
    const inside = resolve.mock.calls.filter(t => t[0] === "desktop.toolbar").at(-1)?.[1];

    expect([outside, inside]).toEqual([{ toolbar: "notes.main" }, { toolbar: "notes.main", toolbarBand: "band-1" }]);
  });

  it("opens the toolbar's menu from Shift+F10 on an item", async () => {
    await showAsync(1000);

    items()[1]?.dispatchEvent(new KeyboardEvent("keydown", { key: "F10", shiftKey: true, bubbles: true }));
    fixture.detectChanges();

    expect(document.querySelector("nol-menu[data-place='desktop.toolbar']")).not.toBeNull();
  });

  it("starts moving the toolbar from its grip and fades while it is dragged", async () => {
    await showAsync(1000);

    element.querySelector(".nol-toolbar-grip")?.dispatchEvent(new PointerEvent("pointerdown", { button: 0, bubbles: true }));
    dragging.set("notes.main");
    fixture.detectChanges();

    expect(begin).toHaveBeenCalledWith("notes.main", expect.any(PointerEvent));
    expect(element.querySelector("nol-toolbar")?.classList.contains("nol-toolbar-dragging")).toBe(true);
  });
});
