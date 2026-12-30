/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */


import { Component } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { userEvent } from "vitest/browser";

import type { JsonValue } from "@noldova/context.json";
import { AppearanceFixture } from "@noldova/ui.components.angular/testing";

import { SelectionMenuComponent } from "../../../../src/app/components/selection-menu/selection-menu.component";
import { BuildTokens } from "../../../../src/app/models/build-tokens";
import { CommandContribution } from "../../../../src/app/models/command-contribution";
import { MenuDeclarations } from "../../../../src/app/models/menu-declarations";
import { CommandService } from "../../../../src/app/services/command.service";
import { EditTargetService } from "../../../../src/app/services/edit-target.service";
import { MenuService } from "../../../../src/app/services/menu.service";
import { WindowDocumentsService } from "../../../../src/app/services/window-documents.service";
import { DomFixture } from "../../../fixtures/dom.fixture";
import { PreloadBridgeFixture } from "../../../fixtures/preload-bridge.fixture";

@Component({
  imports: [SelectionMenuComponent],
  template: `
    <div class="page" tabindex="0" style="position: fixed; top: 100px; left: 100px; width: 400px; font: 16px/24px monospace;">
      <p class="first" style="margin: 0;">alpha beta gamma</p>
      <p class="second" style="margin: 0;">see <a class="docs" href="https://example.com/docs">the docs</a> now<span class="icon" style="user-select: none;">draw</span></p>
    </div>
    <input class="field" value="typed" style="position: fixed; top: 300px; left: 100px;">
    <div class="rich" contenteditable="true" style="position: fixed; top: 340px; left: 100px;">rich text</div>
    <div style="position: fixed; top: 440px; left: 100px;">
      <div class="blocks" style="display: contents;"><p class="opening">one two</p><p class="closing">three four</p></div>
    </div>
    <div class="terminal" tabindex="0" style="position: fixed; top: 400px; left: 100px;">total 8</div>
    <nol-selection-menu />
  `
})
class HostComponent {
}

describe("SelectionMenuComponent", () => {
  let fixture: ComponentFixture<HostComponent>;
  let bridge: PreloadBridgeFixture;
  let asked: JsonValue[];
  let pressed: JsonValue[];

  beforeEach(async () => {
    bridge = PreloadBridgeFixture.install();
    asked = [];
    pressed = [];
    TestBed.configureTestingModule({
      providers: [{
        provide: BuildTokens.menus, useValue: [MenuDeclarations.fromJson("notes", {
          places: [{ name: "notes.more", title: "More", shows: "menu" }],
          groups: [{ name: "notes.quote", place: "desktop.selection", exclusive: false, items: [{ command: "notes.quote", arguments: {} }, { submenu: "notes.more" }] },
            { name: "notes.nested", place: "notes.more", exclusive: false, items: [{ command: "notes.quote", arguments: {}, label: "Nested" }] }]
        })]
      }]
    });
    TestBed.inject(CommandService).setCommands([new CommandContribution("notes.quote", "Quote", "format_quote", null, t => {
      pressed.push(t);
      return Promise.resolve(null);
    }, () => true, null, t => {
      asked.push(t);
      return true;
    })]);
    TestBed.inject(MenuService).setActiveModules(["notes"]);
    fixture = TestBed.createComponent(HostComponent);
    await settledAsync();
  });

  afterEach(() => {
    getSelection()?.removeAllRanges();
    fixture.destroy();
    AppearanceFixture.reset();
    document.querySelector(".cdk-overlay-container")?.replaceChildren();
    PreloadBridgeFixture.remove();
  });

  function one(selector: string): HTMLElement {
    return DomFixture.one(DomFixture.host(fixture), selector);
  }

  function textOf(selector: string): Text {
    const text = one(selector).firstChild;
    if (!(text instanceof Text))
      throw new Error(`${selector} starts with no text.`);
    return text;
  }

  function select(first: string, start: number, last: string, end: number): void {
    getSelection()?.setBaseAndExtent(textOf(first), start, textOf(last), end);
  }

  function boxOf(selector: string, start: number, end: number): DOMRect {
    const range = document.createRange();
    range.setStart(textOf(selector), start);
    range.setEnd(textOf(selector), end);
    return range.getBoundingClientRect();
  }

  function menu(): HTMLElement | null {
    return document.querySelector<HTMLElement>(".cdk-overlay-container nol-menu[data-place=\"desktop.selection\"]");
  }

  function commands(): readonly (string | undefined)[] {
    return [...menu()?.querySelectorAll<HTMLElement>(".nol-place-menu-item, .nol-place-menu-submenu") ?? []].map(t => t.dataset["command"] ?? t.dataset["submenu"]);
  }

  function press(command: string): void {
    document.querySelector<HTMLElement>(`.cdk-overlay-container [data-command="${command}"]`)?.click();
  }

  async function settledAsync(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise(resolve => requestAnimationFrame(resolve));
  }

  async function rightClickAsync(selector: string, box: DOMRect, button: number = 2): Promise<MouseEvent> {
    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: box.left + box.width / 2, clientY: box.top + box.height / 2, button });
    one(selector).dispatchEvent(event);
    await settledAsync();
    return event;
  }

  it("opens on the selected text, with Copy, Copy as Markdown and a module's rows, keeps the selection, and gives a module the text only with the press", async () => {
    select(".first", 6, ".first", 16);
    const event = await rightClickAsync(".first", boxOf(".first", 11, 16));
    const box = menu()?.getBoundingClientRect();
    const shown = commands();
    const known = [...asked];
    press("notes.quote");
    await settledAsync();

    expect([event.defaultPrevented, shown]).toEqual([true, ["desktop.copy", "desktop.copyAsMarkdown", "notes.quote", "notes.more"]]);
    AppearanceFixture.expectPixels(box?.left ?? Number.NaN, event.clientX);
    expect(known.length).toBeGreaterThan(0);
    expect(known.every(t => JSON.stringify(t) === "{\"length\":10}")).toBe(true);
    expect(pressed).toEqual([{ length: 10, text: "beta gamma", markdown: "beta gamma" }]);
    expect([getSelection()?.toString(), menu()]).toEqual(["beta gamma", null]);
  });

  it("opens on text selected in the layer above the page too, by pointer and by key", async () => {
    const frame = document.createElement("iframe");
    document.body.append(frame);
    const layer = frame.contentDocument;
    if (layer === null)
      throw new Error("The frame has no document.");
    layer.body.innerHTML = "<div tabindex=\"0\"><p style=\"margin: 0; font: 16px/24px monospace;\">alpha beta</p></div>";
    TestBed.inject(WindowDocumentsService).add(layer);
    const [host] = layer.getElementsByTagName("div");
    const [text] = layer.getElementsByTagName("p");
    layer.getSelection()?.selectAllChildren(text ?? layer.body);
    const box = text?.getBoundingClientRect() ?? new DOMRect();

    text?.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: box.left + 8, clientY: box.top + 12, button: 2 }));
    await settledAsync();
    const byPointer = commands();
    press("notes.quote");
    await settledAsync();
    host?.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "F10", shiftKey: true }));
    await settledAsync();
    const byKey = commands();
    frame.remove();

    expect([byPointer, byKey]).toEqual([["desktop.copy", "desktop.copyAsMarkdown", "notes.quote", "notes.more"], ["desktop.copy", "desktop.copyAsMarkdown", "notes.quote", "notes.more"]]);
    expect(pressed).toEqual([{ length: 10, text: "alpha beta", markdown: "alpha beta" }]);
  });

  it("stays open on a selection over several paragraphs of a block without a box of its own, as a message's text is", async () => {
    select(".opening", 0, ".closing", 5);
    await rightClickAsync(".opening", boxOf(".opening", 0, 3));
    await settledAsync();
    await settledAsync();

    expect(commands()).toEqual(["desktop.copy", "desktop.copyAsMarkdown", "notes.quote", "notes.more"]);
  });

  it("offers both copies as it opens, before the browser has said that the selection changed", () => {
    const isTold = vi.fn();
    document.addEventListener("selectionchange", isTold, { once: true });
    select(".first", 0, ".first", 5);
    const { left, top } = boxOf(".first", 0, 5);
    one(".first").dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: left + 4, clientY: top + 4, button: 2 }));
    fixture.detectChanges();
    const rows = ["desktop.copy", "desktop.copyAsMarkdown"].map(t => menu()?.querySelector(`[data-command="${t}"]`)?.getAttribute("aria-disabled"));
    document.removeEventListener("selectionchange", isTold);

    expect([rows, isTold.mock.calls.length]).toEqual([[null, null], 0]);
  });

  it("gives a submenu's row the text with its press too", async () => {
    select(".first", 0, ".first", 5);
    await rightClickAsync(".first", boxOf(".first", 0, 5));
    menu()?.querySelector<HTMLElement>("[data-submenu=\"notes.more\"]")?.click();
    await settledAsync();
    document.querySelector<HTMLElement>("nol-menu[data-place=\"notes.more\"] [data-command=\"notes.quote\"]")?.click();
    await settledAsync();

    expect(pressed).toEqual([{ length: 5, text: "alpha", markdown: "alpha" }]);
  });

  it("copies as the system does, and as Markdown through the window's clipboard", async () => {
    select(".first", 0, ".second", 3);
    await rightClickAsync(".first", boxOf(".first", 0, 5));
    press("desktop.copy");
    await settledAsync();
    await rightClickAsync(".first", boxOf(".first", 0, 5));
    press("desktop.copyAsMarkdown");
    await vi.waitFor(() => expect(bridge.copied).toEqual(["alpha beta gamma\n\nsee"]));

    expect([bridge.edits, menu()]).toEqual([["Copy"], null]);
  });

  it("gives every row the text a part answers a copy with, such as a list that draws only the lines in view", async () => {
    one(".page").addEventListener("copy", event => {
      event.clipboardData?.setData("text/plain", "alpha beta gamma\nnot drawn");
      event.preventDefault();
    });
    select(".first", 0, ".first", 16);
    await rightClickAsync(".first", boxOf(".first", 0, 5));
    press("notes.quote");
    await settledAsync();
    await rightClickAsync(".first", boxOf(".first", 0, 5));
    press("desktop.copyAsMarkdown");
    await vi.waitFor(() => expect(bridge.copied).toEqual(["alpha beta gamma\nnot drawn"]));

    expect(pressed).toEqual([{ length: 26, text: "alpha beta gamma\nnot drawn", markdown: "alpha beta gamma\nnot drawn" }]);
  });

  it("opens nothing beside the selection, on text that can't be selected, without a selection, and for another button", async () => {
    await rightClickAsync(".first", boxOf(".first", 0, 5));
    const without = menu();
    select(".first", 6, ".first", 10);
    const beside = [await rightClickAsync(".first", boxOf(".first", 11, 16)), await rightClickAsync(".first", new DOMRect(480, 100, 2, 20)),
      await rightClickAsync(".first", boxOf(".first", 6, 10), 0)].map(t => t.defaultPrevented);
    const isOpenBeside = menu() !== null;
    getSelection()?.selectAllChildren(one(".icon"));
    await rightClickAsync(".icon", boxOf(".icon", 0, 4));

    expect([without, beside, isOpenBeside, menu()]).toEqual([null, [false, false, false], false, null]);
  });

  it("shows a link's rows after the selection's on a web link inside the selection, and leaves a link outside it alone", async () => {
    select(".first", 0, ".docs", 3);
    const inside = await rightClickAsync(".docs", boxOf(".docs", 0, 3));
    const shown = commands();
    press("desktop.openLinkInBrowser");
    await vi.waitFor(() => expect(bridge.links).toEqual(["https://example.com/docs"]));
    const outside = await rightClickAsync(".docs", boxOf(".docs", 4, 8));

    expect([inside.defaultPrevented, shown]).toEqual([true, ["desktop.copy", "desktop.copyAsMarkdown", "notes.quote", "notes.more", "desktop.openLinkInBrowser"]]);
    expect([outside.defaultPrevented, menu()]).toEqual([false, null]);
  });

  it("gives a module's rows the address a link in the selection was written with, and shows no web rows for one that isn't a web address", async () => {
    one(".docs").setAttribute("href", "docs/guide.md");
    getSelection()?.selectAllChildren(one(".second"));
    await rightClickAsync(".docs", boxOf(".docs", 0, 3));
    const shown = commands();
    press("notes.quote");

    await vi.waitFor(() => expect(pressed).toHaveLength(1));
    expect(pressed).toEqual([expect.objectContaining({ url: "docs/guide.md" })]);
    expect(shown).not.toContain("desktop.openLinkInBrowser");
  });

  it("leaves a text field, an editable element and an element with its own selection source to their own menus", async () => {
    const unregister = TestBed.inject(EditTargetService).registerSource(one(".terminal"), { hasSelection: () => true, readSelection: () => "total 8" });
    getSelection()?.selectAllChildren(one(".terminal"));
    await rightClickAsync(".terminal", boxOf(".terminal", 0, 7));
    const inTerminal = menu();
    unregister();
    getSelection()?.selectAllChildren(one(".rich"));
    await rightClickAsync(".rich", boxOf(".rich", 0, 4));
    const inRich = menu();
    await rightClickAsync(".field", one(".field").getBoundingClientRect());

    expect([inTerminal, inRich, menu()]).toEqual([null, null, null]);
  });

  it("opens below the selection's last line with Shift+F10 and the menu key, and gives the focus back", async () => {
    one(".page").focus();
    select(".first", 0, ".first", 5);
    const line = boxOf(".first", 0, 5);
    await userEvent.keyboard("{Shift>}{F10}{/Shift}");
    await settledAsync();
    const box = menu()?.getBoundingClientRect();
    const isRowFocused = menu()?.contains(document.activeElement);
    await userEvent.keyboard("{Escape}");
    await settledAsync();
    const focused = document.activeElement;
    focused?.dispatchEvent(new KeyboardEvent("keydown", { key: "ContextMenu", bubbles: true, cancelable: true }));
    await settledAsync();
    const isOpenAgain = menu() !== null;

    AppearanceFixture.expectPixels(box?.left ?? Number.NaN, line.left);
    AppearanceFixture.expectPixels(box?.top ?? Number.NaN, line.bottom);
    expect([isRowFocused, focused, isOpenAgain, getSelection()?.toString()]).toEqual([true, one(".page"), true, "alpha"]);
  });

  it("opens from the page itself, and not from another key, another element or without a selection", async () => {
    const keyAsync = async (target: Element, key: string): Promise<boolean> => {
      target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
      await settledAsync();
      const isOpen = menu() !== null;
      document.body.click();
      await settledAsync();
      return isOpen;
    };
    const without = await keyAsync(document.body, "ContextMenu");
    select(".first", 0, ".first", 5);

    expect([without, await keyAsync(document.body, "a"), await keyAsync(document.body, "F10"), await keyAsync(one(".terminal"), "ContextMenu"),
      await keyAsync(one(".field"), "ContextMenu"), await keyAsync(document.body, "ContextMenu")]).toEqual([false, false, false, false, false, true]);
  });
});
