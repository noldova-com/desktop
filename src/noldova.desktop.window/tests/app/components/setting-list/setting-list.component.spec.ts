/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type WritableSignal, signal } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import type {} from "@vitest/browser-playwright";
import { page, userEvent } from "vitest/browser";

import { DefaultTheme, type Theme, ThemeMode } from "@noldova/ui.components.angular";
import { AppearanceFixture } from "@noldova/ui.components.angular/testing";

import { SettingListComponent } from "../../../../src/app/components/setting-list/setting-list.component";
import { DomFixture } from "../../../fixtures/dom.fixture";
import { SeededRandom } from "../../../fixtures/seeded-random";
import { SettingListParent } from "../../../fixtures/setting-list-parent";

describe("SettingListComponent", () => {
  let fixture: ComponentFixture<SettingListComponent>;
  let changes: (readonly string[])[];
  let listed: WritableSignal<readonly string[]>;

  function render(items: readonly string[], check: ((value: string) => string | null) | null = null, theme: Theme = DefaultTheme.theme, mode: ThemeMode = ThemeMode.Light): HTMLElement {
    AppearanceFixture.apply(theme, mode);
    fixture = TestBed.createComponent(SettingListComponent);
    fixture.componentRef.setInput("label", "Ignored files");
    fixture.componentRef.setInput("describedBy", "notes-ignored-description");
    listed = signal(items);
    fixture.componentRef.setInput("items", listed);
    fixture.componentRef.setInput("maxLength", 40);
    fixture.componentRef.setInput("check", check);
    fixture.componentInstance.changed.subscribe(t => changes.push(t));
    fixture.detectChanges();
    return DomFixture.host(fixture);
  }

  function show(items: readonly string[]): void {
    listed.set(items);
  }

  function saveAtOnce(answer: (items: readonly string[]) => readonly string[] = t => t): void {
    fixture.componentInstance.changed.subscribe(t => show(answer(t)));
  }

  async function press(list: HTMLElement, name: string): Promise<void> {
    DomFixture.one(list, `[aria-label='${name}']`).focus();
    await userEvent.keyboard("{Enter}");
  }

  function withoutSpaces(value: string): string | null {
    return value.includes(" ") ? "Enter a pattern without spaces." : null;
  }

  function texts(list: HTMLElement): readonly string[] {
    return DomFixture.all(list, ".nol-setting-list-text").map(t => t.textContent ?? String.empty);
  }

  function field(list: HTMLElement): HTMLInputElement {
    return DomFixture.oneOf(list, ".nol-setting-list-field", HTMLInputElement);
  }

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    await userEvent.unhover(document.body);
    changes = [];
  });

  afterEach(() => {
    AppearanceFixture.reset();
  });

  it("shows each item in order with Edit and Remove named by the item, then Add item, as a group named and described like its setting", () => {
    const list = render(["*.log", "dist", "*.log"]);

    expect([list.getAttribute("role"), list.getAttribute("aria-label"), list.getAttribute("aria-describedby")]).toEqual(["group", "Ignored files", "notes-ignored-description"]);
    expect(texts(list)).toEqual(["*.log", "dist", "*.log"]);
    expect(DomFixture.all(list, ".nol-setting-list-edit").map(t => t.getAttribute("aria-label"))).toEqual(["Edit *.log", "Edit dist", "Edit *.log"]);
    expect(DomFixture.all(list, ".nol-setting-list-remove").map(t => t.getAttribute("aria-label"))).toEqual(["Remove *.log", "Remove dist", "Remove *.log"]);
    expect(DomFixture.one(list, ".nol-setting-list-add").textContent?.trim()).toBe("Add item");
  });

  it("shows only Add item for an empty list", () => {
    const list = render([]);

    expect([list.querySelector("ul"), DomFixture.all(list, "button").map(t => t.textContent?.trim())]).toEqual([null, ["Add item"]]);
  });

  it("adds a trimmed item from the keyboard alone, and takes focus back to Add item", async () => {
    const list = render(["dist"]);

    DomFixture.one(list, ".nol-setting-list-add").focus();
    await userEvent.keyboard("{Enter}");
    await settle();
    const opened = [document.activeElement === field(list), field(list).value, field(list).getAttribute("aria-label"), field(list).getAttribute("maxlength")];
    await userEvent.keyboard("  *.tmp {Enter}");
    await settle();

    expect(opened).toEqual([true, String.empty, "Ignored files item", "40"]);
    expect(changes).toEqual([["dist", "*.tmp"]]);
    expect([list.querySelector(".nol-setting-list-field"), document.activeElement === DomFixture.one(list, ".nol-setting-list-add")]).toEqual([null, true]);
  });

  it("edits an item in place with its text, saves it with Enter or OK, and takes focus back to its Edit", async () => {
    const list = render(["*.log", "dist"]);

    DomFixture.present(DomFixture.all(list, ".nol-setting-list-edit")[1]).focus();
    await userEvent.keyboard("{Enter}");
    await settle();
    const opened = [document.activeElement === field(list), field(list).value, texts(list)];
    await userEvent.clear(field(list));
    await userEvent.keyboard("build{Enter}");
    await settle();
    const refocused = document.activeElement === DomFixture.all(list, ".nol-setting-list-edit")[1];
    await page.getByRole("button", { name: "Edit *.log" }).click();
    await settle();
    await userEvent.clear(field(list));
    await userEvent.type(field(list), "*.txt");
    await page.getByRole("button", { name: "OK" }).click();
    await settle();

    expect(opened).toEqual([true, "dist", ["*.log"]]);
    expect([refocused, changes]).toEqual([true, [["*.log", "build"], ["*.txt", "dist"]]]);
  });

  it("closes the field without a change on Escape, which it keeps from the page, on Cancel, and on a blank item", async () => {
    const list = render(["dist"]);
    const passed: string[] = [];
    const listen = (event: KeyboardEvent): number => passed.push(event.key);
    document.addEventListener("keydown", listen);
    let closed: readonly unknown[] = [];

    try {
      await page.getByRole("button", { name: "Edit dist" }).click();
      await settle();
      await userEvent.keyboard("x{Escape}");
      await settle();
      closed = [list.querySelector(".nol-setting-list-field"), document.activeElement === DomFixture.one(list, ".nol-setting-list-edit")];
      await page.getByRole("button", { name: "Add item" }).click();
      await settle();
      await page.getByRole("button", { name: "Cancel" }).click();
      await settle();
      await page.getByRole("button", { name: "Add item" }).click();
      await settle();
      await userEvent.keyboard("   {Enter}");
      await settle();
    } finally {
      document.removeEventListener("keydown", listen);
    }

    expect(closed).toEqual([null, true]);
    expect([changes, passed.includes("Escape"), texts(list), list.querySelector(".nol-setting-list-field")]).toEqual([[], false, ["dist"], null]);
  });

  it("saves nothing on an Enter that commits an input method's composition, marked as composing or with key code 229, and saves on the next Enter", async () => {
    const list = render(["dist"]);

    await page.getByRole("button", { name: "Add item" }).click();
    await settle();
    await userEvent.keyboard("ab");
    for (const init of [{ isComposing: true }, { keyCode: 229 }])
      field(list).dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, ...init }));
    await settle();
    const composing = [changes.length, list.querySelector(".nol-setting-list-field") !== null];
    await userEvent.keyboard("{Enter}");
    await settle();

    expect(composing).toEqual([0, true]);
    expect(changes).toEqual([["dist", "ab"]]);
  });

  it("keeps the field open on an Escape that cancels an input method's composition, marked as composing or with key code 229, letting it through", async () => {
    const list = render(["dist"]);
    const passed: string[] = [];
    const listen = (event: KeyboardEvent): number => passed.push(event.key);
    document.addEventListener("keydown", listen);

    try {
      await page.getByRole("button", { name: "Edit dist" }).click();
      await settle();
      for (const init of [{ isComposing: true }, { keyCode: 229 }])
        field(list).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, ...init }));
      await settle();
    } finally {
      document.removeEventListener("keydown", listen);
    }

    expect([list.querySelector(".nol-setting-list-field") !== null, passed, changes]).toEqual([true, ["Escape", "Escape"], []]);
  });

  it("takes typed text only from its own field", async () => {
    const list = render(["dist"]);

    await page.getByRole("button", { name: "Edit dist" }).click();
    await settle();
    fixture.debugElement.query(By.css(".nol-setting-list-field")).triggerEventHandler("input", { target: document.createElement("div") });
    await page.getByRole("button", { name: "OK" }).click();
    await settle();

    expect([changes, texts(list)]).toEqual([[["dist"]], ["dist"]]);
  });

  it("removes an item and takes focus to the next item's Remove, or to Add item after the last", async () => {
    const list = render(["a", "b", "c"]);
    saveAtOnce();

    await page.getByRole("button", { name: "Remove b" }).click();
    await settle();
    const next = document.activeElement?.getAttribute("aria-label");
    DomFixture.present(DomFixture.all(list, ".nol-setting-list-remove")[1]).focus();
    await userEvent.keyboard("{Enter}");
    await settle();

    expect([next, changes]).toEqual(["Remove c", [["a", "c"], ["a"]]]);
    expect(document.activeElement === DomFixture.one(list, ".nol-setting-list-add")).toBe(true);
  });

  it("takes the focus to the item after a removed one when both say the same, and to the open field when that item or a new one is typed", async () => {
    const list = render(["a", "a", "b"]);
    saveAtOnce();
    DomFixture.present(DomFixture.all(list, ".nol-setting-list-remove")[0]).focus();
    await userEvent.keyboard("{Enter}");
    await settle();
    const same = document.activeElement === DomFixture.all(list, ".nol-setting-list-remove")[0];
    await press(list, "Edit b");
    await settle();
    await press(list, "Remove a");
    await settle();
    const kept = document.activeElement === field(list);
    await userEvent.keyboard("{Escape}");
    await settle();
    await page.getByRole("button", { name: "Add item" }).click();
    await settle();
    await press(list, "Remove b");
    await settle();

    expect([same, kept, document.activeElement === field(list)]).toEqual([true, true, true]);
    expect(changes).toEqual([["a", "b"], ["b"], []]);
  });

  it("takes the focus past an equal item that stays, to the item after the removed one or to Add item, so the next Enter never removes the equal one", async () => {
    const list = render(["a", "a", "b"]);
    saveAtOnce();
    DomFixture.present(DomFixture.all(list, ".nol-setting-list-remove")[1]).focus();
    await userEvent.keyboard("{Enter}");
    await settle();
    await userEvent.keyboard("{Enter}");
    show(["a", "a"]);
    await settle();
    DomFixture.present(DomFixture.all(list, ".nol-setting-list-remove")[1]).focus();
    await userEvent.keyboard("{Enter}");
    await settle();

    expect(changes).toEqual([["a", "b"], ["a"], ["a"]]);
    expect(document.activeElement === DomFixture.one(list, ".nol-setting-list-add")).toBe(true);
  });

  it("takes the focus to Add item when the items change otherwise than by the removal, and leaves it where the person put it meanwhile", async () => {
    const list = render(["a", "a", "b"]);
    const answers = [["a", "c"], ["c"]];
    saveAtOnce(() => answers.shift() ?? []);
    DomFixture.present(DomFixture.all(list, ".nol-setting-list-remove")[1]).focus();
    await userEvent.keyboard("{Enter}");
    await settle();
    const changed = document.activeElement === DomFixture.one(list, ".nol-setting-list-add");
    DomFixture.one(list, "[aria-label='Remove a']").focus();
    DomFixture.one(list, "[aria-label='Remove a']").click();
    DomFixture.one(list, "[aria-label='Edit c']").focus();
    await settle();

    expect([changed, document.activeElement?.getAttribute("aria-label"), changes]).toEqual([true, "Edit c", [["a", "b"], ["c"]]]);
  });

  it("removes one item for two presses of its Remove before the list is drawn anew", async () => {
    const parent = await SettingListParent.createAsync(["a", "a", "b"]);

    parent.click("Remove a");
    parent.click("Remove a");
    await parent.renderAsync();
    parent.click("Remove a");

    expect(parent.sent).toEqual([["a", "b"], ["b"]]);
  });

  it("removes an item on a new press when the first removal failed before the list was drawn anew", async () => {
    const parent = await SettingListParent.createAsync(["a", "b"]);

    parent.click("Remove a");
    parent.fail();
    await parent.renderAsync();
    parent.click("Remove a");

    expect(parent.sent).toEqual([["b"], ["b"]]);
  });

  it("takes the focus to Add item when the item of a removal that failed before the list was drawn anew goes later by itself", async () => {
    const parent = await SettingListParent.createAsync(["a", "b"]);
    parent.focus("Remove a");

    parent.click("Remove a");
    parent.fail();
    await parent.renderAsync();
    parent.stored.set(["b"]);
    await parent.renderAsync();

    expect(document.activeElement?.textContent?.trim()).toBe("Add item");
  });

  it("keeps a new item's field and its text when the items change under it, and adds to the items as they then are", async () => {
    const list = render(["a", "b"]);
    await page.getByRole("button", { name: "Add item" }).click();
    await settle();
    await userEvent.keyboard("dra");

    show(["a", "b", "c"]);
    await settle();
    await userEvent.keyboard("ft{Enter}");
    await settle();

    expect(changes).toEqual([["a", "b", "c", "draft"]]);
    expect(list.querySelector(".nol-setting-list-field")).toBeNull();
  });

  it("keeps an item's field, its text and the focus with the item when another comes back before it, and closes it once the item goes", async () => {
    const list = render(["b", "c"]);
    await page.getByRole("button", { name: "Edit c" }).click();
    await settle();
    await userEvent.keyboard("{End}d");

    show(["a", "b", "c"]);
    await settle();
    const kept = [field(list).value, document.activeElement === field(list), DomFixture.closest(field(list), "li").getAttribute("data-item"), texts(list)];
    await userEvent.keyboard("e{Enter}");
    await settle();
    const refocused = document.activeElement === DomFixture.all(list, ".nol-setting-list-edit")[2];
    await press(list, "Edit c");
    await settle();
    show(["a", "b"]);
    await settle();

    expect(kept).toEqual(["cd", true, "2", ["a", "b"]]);
    expect([refocused, changes, list.querySelector(".nol-setting-list-field")]).toEqual([true, [["a", "b", "cde"]], null]);
  });

  it("saves over the edited item alone when the items change on both sides of it at once, and closes its field when another item takes its place", async () => {
    const list = render(["b", "c"]);
    await page.getByRole("button", { name: "Edit b" }).click();
    await settle();
    await userEvent.keyboard("{End}x");

    show(["a", "b"]);
    await settle();
    const kept = [field(list).value, document.activeElement === field(list), texts(list)];
    await userEvent.keyboard("y{Enter}");
    await settle();
    await press(list, "Edit b");
    await settle();
    show(["a", "d"]);
    await settle();

    expect(kept).toEqual(["bx", true, ["a"]]);
    expect([changes, list.querySelector(".nol-setting-list-field"), texts(list)]).toEqual([[["a", "bxy"]], null, ["a", "d"]]);
  });

  it("saves over one of two equal items alone when the removed one comes back while the other is edited", async () => {
    const list = render(["b", "b", "c"]);
    await page.getByRole("button", { name: "Remove b" }).first().click();
    show(changes[0] ?? []);
    await settle();
    await press(list, "Edit b");
    await settle();
    await userEvent.keyboard("{End}x");

    show(["b", "b", "c"]);
    await settle();
    await userEvent.keyboard("{Enter}");
    await settle();

    expect([changes, texts(list)]).toEqual([[["b", "c"], ["bx", "b", "c"]], ["b", "b", "c"]]);
  });

  it("shows the item's own text when the person goes from one of two equal items to the other without saving", async () => {
    const list = render(["a", "a"]);
    await page.getByRole("button", { name: "Edit a" }).first().click();
    await settle();
    await userEvent.keyboard("{End}x");

    await press(list, "Edit a");
    await settle();
    const opened = [field(list).value, document.activeElement === field(list), DomFixture.closest(field(list), "li").getAttribute("data-item")];
    await userEvent.keyboard("{End}y{Enter}");

    expect([opened, changes]).toEqual([["a", true, "1"], [["a", "ay"]]]);
  });

  it("takes the focus of an open field, an Edit or a Remove whose item goes by itself to Add item, never to another item, and leaves it where the person put it", async () => {
    const list = render(["a", "b", "c", "d"]);
    const focused = (): string => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.textContent?.trim() ?? String.empty;
    const places: string[] = [];
    await page.getByRole("button", { name: "Edit b" }).click();
    await settle();
    show(["a", "c", "d"]);
    await settle();
    places.push(focused());
    DomFixture.one(list, "[aria-label='Edit c']").focus();
    show(["a", "d"]);
    await settle();
    places.push(focused());
    DomFixture.one(list, "[aria-label='Remove a']").focus();
    show(["b", "c"]);
    await settle();
    places.push(focused());
    DomFixture.one(list, "[aria-label='Remove c']").focus();
    show(["c"]);
    await settle();
    places.push(focused());
    DomFixture.one(list, "[aria-label='Remove c']").blur();
    show([]);
    await settle();
    places.push(String(document.activeElement === document.body));

    expect(places).toEqual(["Add item", "Add item", "Add item", "Remove c", "true"]);
  });

  it("follows the nearest of the items that say what the edited one did", async () => {
    const list = render(["b", "a", "a", "b"]);
    await page.getByRole("button", { name: "Edit b" }).last().click();
    await settle();
    await userEvent.keyboard("{End}x");

    show(["b", "a", "b"]);
    await settle();
    const kept = [field(list).value, document.activeElement === field(list), DomFixture.closest(field(list), "li").getAttribute("data-item")];
    await userEvent.keyboard("{Enter}");

    expect([kept, changes]).toEqual([["bx", true, "2"], [["b", "a", "bx"]]]);
  });

  it("closes the field of an item whose earlier change is taken back", async () => {
    const list = render(["a", "b"]);
    await page.getByRole("button", { name: "Edit b" }).click();
    await settle();
    await userEvent.keyboard("{End}x{Enter}");
    show(changes[0] ?? []);
    await settle();
    await press(list, "Edit bx");
    await settle();
    await userEvent.keyboard("{End}y");

    show(["a", "b"]);
    await settle();

    expect([changes, list.querySelector(".nol-setting-list-field"), texts(list)]).toEqual([[["a", "bx"]], null, ["a", "b"]]);
  });

  it.each([
    ["saves over the edited item alone when it is still listed", ["a", "b"], ["a", "bx"]],
    ["closes the field when the edited item is gone", ["a", "d"], ["b", "c"]]
  ])("%s after a reset that follows a saved edit", async (_name, reset, sent) => {
    const list = render(["a", "c"]);
    await page.getByRole("button", { name: "Edit a" }).click();
    await settle();
    await userEvent.keyboard("{End}{Backspace}b{Enter}");
    show(["b", "c"]);
    await settle();
    await press(list, "Edit b");
    await settle();
    await userEvent.keyboard("{End}x");

    show(reset);
    await settle();
    if (sent[1] === "bx")
      await userEvent.keyboard("{Enter}");
    await settle();

    expect([changes.at(-1), list.querySelector(".nol-setting-list-field"), texts(list)]).toEqual([sent, null, reset]);
  });

  it("changes nothing on Enter when the edited item has just gone, and moves the typed text into a new item's field", async () => {
    const parent = await SettingListParent.createAsync(["a", "b"]);
    parent.click("Edit b");
    await parent.renderAsync();
    parent.type("bx");

    parent.stored.set(["a", "c"]);
    parent.press("Enter");
    await parent.renderAsync();
    const moved = [parent.field()?.value, parent.field()?.closest("li") ?? null, document.activeElement === parent.field(), [...parent.sent]];
    parent.press("Enter");
    parent.press("Enter");

    expect(moved).toEqual(["bx", null, true, []]);
    expect(parent.sent).toEqual([["a", "c", "bx"]]);
  });

  it("opens and removes nothing when the item has just gone, and removes only that item when the list has just changed", async () => {
    const parent = await SettingListParent.createAsync(["a", "b", "c"]);

    parent.stored.set(["b", "c"]);
    parent.click("Remove a");
    parent.click("Edit a");
    const gone = [...parent.sent];
    parent.stored.set(["d", "b", "c"]);
    parent.click("Remove b");
    await parent.renderAsync();

    expect([gone, parent.sent, parent.field()]).toEqual([[], [["d", "c"]], null]);
  });

  it("takes the focus to the next item's Remove when the list has just changed before a removal", async () => {
    const parent = await SettingListParent.createAsync(["a", "b", "c"]);
    parent.focus("Remove b");

    parent.stored.set(["b", "c"]);
    parent.click("Remove b");
    await parent.renderAsync();

    expect([parent.sent, document.activeElement?.getAttribute("aria-label")]).toEqual([[["c"]], "Remove c"]);
  });

  it.each([1, 2, 3, 4, 5, 6, 7, 8])("changes no item but the edited or removed one in any order of edits, removals, failed saves and resets, order %i", async seed => {
    const parent = await SettingListParent.createAsync(["a", "b", "a", "c"]);
    const random = new SeededRandom(seed);
    const counts = new Map<string, number>();

    for (let step = 0; step < 200; step++) {
      const count = parent.sent.length;
      const action = await parent.actAsync(random);
      const sent = parent.sent.slice(count);
      const newest = parent.newest.slice(count);
      const isExpected = sent.length === 0 || (sent.length === 1 && action.allows(DomFixture.present(newest[0]), DomFixture.present(sent[0])));
      counts.set(action.name, (counts.get(action.name) ?? 0) + sent.length);
      expect(isExpected, JSON.stringify([step, action, newest, sent])).toBe(true);
      if (random.below(2) === 0)
        await parent.renderAsync();
    }

    expect(["add", "edit", "remove"].filter(t => (counts.get(t) ?? 0) === 0)).toEqual([]);
  });

  it("refuses an item its check answers with a message under the field, keeps the typed text, and saves it once fixed", async () => {
    const list = render(["dist"], withoutSpaces);

    await page.getByRole("button", { name: "Add item" }).click();
    await settle();
    await userEvent.keyboard("a b{Enter}");
    await settle();
    const message = DomFixture.one(list, "[role=alert]");
    const refused = [field(list).value, field(list).getAttribute("aria-invalid"), field(list).getAttribute("aria-describedby") === message.id, message.textContent?.trim(), [...changes]];
    await userEvent.clear(field(list));
    await userEvent.keyboard("ab{Enter}");
    await settle();

    expect(refused).toEqual(["a b", "true", true, "Enter a pattern without spaces.", []]);
    expect([changes, list.querySelector("[role=alert]")]).toEqual([[["dist", "ab"]], null]);
  });

  it("names a stored item its check refuses with the message under it, describing its Edit, and leaves the item as stored", () => {
    const list = render(["dist", "a b"], withoutSpaces);
    const messages = DomFixture.all(list, "[role=alert]");
    const message = DomFixture.present(messages[0]);

    expect(messages.map(t => t.textContent?.trim())).toEqual(["Enter a pattern without spaces."]);
    expect(DomFixture.closest(message, "li").getAttribute("data-item")).toBe("1");
    expect(DomFixture.all(list, ".nol-setting-list-edit").map(t => t.getAttribute("aria-describedby"))).toEqual([null, message.id]);
    expect([texts(list), changes]).toEqual([["dist", "a b"], []]);
  });

  for (const mode of AppearanceFixture.modes)
    for (const theme of AppearanceFixture.themes) {
      it(`lines each item's text from the list's start with Remove at its end, a kit row high and one row gap apart, a wrapped one keeping its buttons on its first line, in the ${theme.id} theme in ${mode} mode`, () => {
        const list = render(["*.log", "a much longer pattern that wraps"], null, theme, mode);
        list.style.width = "12rem";
        const host = list.getBoundingClientRect();
        const height = AppearanceFixture.measureLook("row-height");
        const measured = DomFixture.all(list, ".nol-setting-list-line").map(line => {
          const box = line.getBoundingClientRect();
          const text = DomFixture.one(line, ".nol-setting-list-text").getBoundingClientRect();
          const remove = DomFixture.one(line, ".nol-setting-list-remove").getBoundingClientRect();
          return [Math.round(text.left - host.left), Math.round(host.right - remove.right), Math.round(box.height) >= Math.round(height), text.right <= remove.left];
        });
        const lines = DomFixture.all(list, ".nol-setting-list-line").map(t => t.getBoundingClientRect());
        const [single, wrapped] = [DomFixture.present(lines[0]), DomFixture.present(lines[1])];
        const offsets = [".nol-setting-list-edit", ".nol-setting-list-remove"].map(t => DomFixture.all(list, t).map((button, index) => {
          const box = button.getBoundingClientRect();
          return box.top + box.height / 2 - DomFixture.present(lines[index]).top;
        }));
        const add = DomFixture.one(list, ".nol-setting-list-add").getBoundingClientRect();

        expect(measured).toEqual([[0, 0, true, true], [0, 0, true, true]]);
        AppearanceFixture.expectPixels(single.height, height);
        AppearanceFixture.expectPixels(wrapped.top - single.bottom, AppearanceFixture.measureLook("row-gap"));
        expect(wrapped.height).toBeGreaterThan(single.height + 1);
        for (const offset of offsets.flat())
          AppearanceFixture.expectPixels(offset, height / 2);
        expect([Math.round(add.left - host.left), list.scrollWidth <= list.clientWidth]).toEqual([0, true]);
      });

      it(`stretches the field from the list's start with OK and Cancel at its end, and puts a refusal under the field from its start, in the ${theme.id} theme in ${mode} mode`, async () => {
        const list = render(["dist"], withoutSpaces, theme, mode);
        list.style.width = "24rem";
        await page.getByRole("button", { name: "Edit dist" }).click();
        await settle();
        await userEvent.clear(field(list));
        await userEvent.keyboard("a b{Enter}");
        await settle();
        const host = list.getBoundingClientRect();
        const input = field(list).getBoundingClientRect();
        const ok = DomFixture.one(list, ".nol-setting-list-save").getBoundingClientRect();
        const cancel = DomFixture.one(list, ".nol-setting-list-cancel").getBoundingClientRect();
        const message = DomFixture.one(list, "[role=alert]").getBoundingClientRect();
        const gap = AppearanceFixture.measureLook("space-2");

        expect([Math.round(input.left - host.left), Math.round(host.right - cancel.right), Math.round(ok.left - input.right - gap), Math.round(cancel.left - ok.right - gap)])
          .toEqual([0, 0, 0, 0]);
        expect([Math.round(input.top + input.height / 2 - (ok.top + ok.height / 2)), Math.round(message.left - input.left), message.top >= input.bottom]).toEqual([0, 0, true]);
      });
    }
});
