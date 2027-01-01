/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { getDebugNode } from "@angular/core";
import "@noldova/context.core";
import { TestBed } from "@angular/core/testing";
import { DefaultTheme, ThemeMode, TooltipDirective } from "@noldova/ui.components.angular";
import { AppearanceFixture } from "@noldova/ui.components.angular/testing";
import { userEvent } from "vitest/browser";

import { Confirmation } from "../../../../src/app/models/confirmation";
import { ListedConfirmation } from "../../../../src/app/models/listed-confirmation";
import { ConfirmationService } from "../../../../src/app/services/confirmation.service";
import { DomFixture } from "../../../fixtures/dom.fixture";
import { TooltipFixture } from "../../../fixtures/tooltip.fixture";

describe("ConfirmationDialogComponent", () => {
  const question = new Confirmation("Delete this note?", "It is deleted for good.", "Delete the note");
  let confirmations: ConfirmationService;
  let closing: AbortController;

  beforeEach(() => {
    confirmations = TestBed.inject(ConfirmationService);
    closing = new AbortController();
  });

  afterEach(async () => {
    closing.abort();
    await closedAsync();
    AppearanceFixture.reset();
  });

  function button(choice: string): HTMLButtonElement {
    return DomFixture.oneOf(document, `[data-nol-confirmation=${choice}]`, HTMLButtonElement);
  }

  function texts(selector: string): string[] {
    return [...document.querySelectorAll(selector)].map(t => (t.textContent ?? String.empty).trim());
  }

  async function openedAsync(): Promise<void> {
    await vi.waitFor(() => expect(document.activeElement).toBe(button("Cancel")));
  }

  async function closedAsync(): Promise<void> {
    await vi.waitFor(() => expect(document.querySelector("nol-confirmation-dialog")).toBeNull());
  }

  async function replacedAsync(old: HTMLElement): Promise<void> {
    await vi.waitFor(() => expect([old.isConnected, document.activeElement]).toEqual([false, button("Cancel")]));
  }

  it("shows the question with the focus on Cancel, and answers yes only on the button that says what it does", async () => {
    const asked = confirmations.confirmAsync(question, closing.signal);
    await openedAsync();
    const shown = [texts(".nol-dialog-title"), texts(".nol-confirmation-text"), texts(".nol-dialog-actions button")];

    button("Confirm").click();

    expect(await asked).toBe(true);
    await closedAsync();
    expect(shown).toEqual([["Delete this note?"], ["It is deleted for good."], ["Cancel", "Delete the note"]]);
    expect(confirmations.question()).toBeNull();
  });

  it("describes the dialog with the text, so a screen reader says what will happen", async () => {
    void confirmations.confirmAsync(question, closing.signal);
    await openedAsync();
    const text = DomFixture.oneOf(document, ".nol-confirmation-text", HTMLParagraphElement);

    expect(text.id).not.toBe(String.empty);
    expect(text.closest("[aria-describedby]")?.getAttribute("aria-describedby")).toBe(text.id);
  });

  it("lists what each row says between the text and the note, and describes the dialog with all of it", async () => {
    void confirmations.confirmAsync(new ListedConfirmation("Move?", "These load again:", [{ name: "Plan", text: "a call ends." }, { name: "List", text: "text is lost." }], "A download stops.", "Move"), closing.signal);
    await openedAsync();
    const body = DomFixture.oneOf(document, ".nol-dialog-body", HTMLElement);
    const describing = DomFixture.present(body.closest("[aria-describedby]")?.getAttribute("aria-describedby")).split(" ");

    expect(texts(".nol-confirmation-row").map(t => t.replace(/\s+/gu, " "))).toEqual(["Plan: a call ends.", "List: text is lost."]);
    expect([...body.children].map(t => [t.localName, describing.includes(t.id)])).toEqual([["p", true], ["ul", true], ["p", true]]);
    expect(texts(".nol-confirmation-text")).toEqual(["These load again:", "A download stops."]);
  });

  it("shows no note where the list has none", async () => {
    void confirmations.confirmAsync(new ListedConfirmation("Move?", "These load again:", [{ name: "Plan", text: "a call ends." }], null, "Move"), closing.signal);
    await openedAsync();

    expect(texts(".nol-confirmation-text")).toEqual(["These load again:"]);
  });

  it.each(AppearanceFixture.modes)("stands the names in one column, cut at two fifths of the row, and the losses whole in another, and scrolls many rows inside the dialog, in %s mode", async mode => {
    AppearanceFixture.apply(DefaultTheme.theme, mode);
    const long = "A very long name of a page that no dialog of this width can show whole";
    const loss = "a call or a recording ends, what it is sending now may not arrive, and what you changed in the PDF is lost.";
    const rows = [{ name: long, text: "text is lost." }, { name: long, text: loss }, { name: "Plan", text: loss }, ...Array.from({ length: 80 }, () => ({ name: "Plan", text: "text is lost." }))];
    void confirmations.confirmAsync(new ListedConfirmation("Move?", "These load again:", rows, null, "Move"), closing.signal);
    await openedAsync();
    const body = DomFixture.oneOf(document, ".nol-dialog-body", HTMLElement);
    const [area, style] = [body.getBoundingClientRect(), getComputedStyle(body)];
    const [start, end] = [area.left + Number.parseFloat(style.paddingLeft), area.left + body.clientWidth - Number.parseFloat(style.paddingRight)];
    const dialog = DomFixture.oneOf(document, "nol-dialog", HTMLElement).getBoundingClientRect();
    const names = DomFixture.all(document, ".nol-confirmation-name");
    const losses = DomFixture.all(document, ".nol-confirmation-loss");
    const column = DomFixture.present(names[0]).getBoundingClientRect();
    const lines = losses.map(t => {
      const range = document.createRange();
      range.selectNodeContents(t);
      return [...range.getClientRects()];
    });

    expect(names.slice(0, 3).map(t => t.scrollWidth > t.clientWidth)).toEqual([true, true, false]);
    AppearanceFixture.expectPixels(column.left, start);
    AppearanceFixture.expectPixels(column.width, (end - start) * 0.4);
    for (const name of names)
      AppearanceFixture.expectPixels(name.getBoundingClientRect().left, start);
    expect(lines.slice(0, 3).map(t => t.length > 1)).toEqual([false, true, true]);
    for (const line of lines.flat())
      AppearanceFixture.expectPixels(line.left, column.right + AppearanceFixture.toPixels(0.75));
    expect(lines.flat().filter(t => t.right > end + 0.5)).toEqual([]);
    expect([body.scrollHeight > body.clientHeight, body.scrollWidth > body.clientWidth]).toEqual([true, false]);
    expect([dialog.top >= 0, dialog.bottom <= innerHeight, button("Confirm").getBoundingClientRect().bottom <= dialog.bottom]).toEqual([true, true, true]);
    expect(names.slice(0, 3).map(t => getComputedStyle(t).color)).toEqual(Array.from({ length: 3 }, () => style.color));
    expect(losses.slice(0, 3).map(t => getComputedStyle(t).color)).toEqual(Array.from({ length: 3 }, () => AppearanceFixture.readColor(DefaultTheme.theme, mode, "text-muted")));
  });

  it("ends a cut name with an ellipsis and shows it whole in its own tooltip, and gives a short name none", async () => {
    AppearanceFixture.apply(DefaultTheme.theme, ThemeMode.Light);
    const cut = ["spring", "autumn"].map(t => `A very long name of a page about the garden in ${t}`);
    const rows = [...cut, "Plan"].map((name, index) => ({ name, text: `loss ${index}.` }));
    void confirmations.confirmAsync(new ListedConfirmation("Move?", "These load again:", rows, null, "Move"), closing.signal);
    await openedAsync();
    const names = DomFixture.all(document, ".nol-confirmation-name");
    const shown = names.map(t => {
      const tooltip = DomFixture.present(getDebugNode(t)).injector.get(TooltipDirective);
      tooltip.show();
      const isShown = tooltip.isShown;
      tooltip.hide();
      return isShown;
    });

    for (const [index, name] of cut.entries())
      await TooltipFixture.expectTooltipAsync(DomFixture.present(names[index]), name);
    expect(shown).toEqual([true, true, false]);
    expect(names.map(t => t.scrollWidth > t.clientWidth)).toEqual([true, true, false]);
    expect(names.map(t => getComputedStyle(t)).map(t => [t.textOverflow, t.overflowX, t.whiteSpace])).toEqual(names.map(() => ["ellipsis", "hidden", "nowrap"]));
  });

  it("makes the names' column no wider than its longest name", async () => {
    AppearanceFixture.apply(DefaultTheme.theme, ThemeMode.Light);
    void confirmations.confirmAsync(new ListedConfirmation("Move?", "These load again:", [{ name: "Plan", text: "a call ends." }, { name: "Garden", text: "text is lost." }], null, "Move"), closing.signal);
    await openedAsync();
    const names = DomFixture.all(document, ".nol-confirmation-name");
    const range = document.createRange();
    range.selectNodeContents(DomFixture.present(names[1]));

    for (const name of names)
      AppearanceFixture.expectPixels(name.getBoundingClientRect().width, range.getBoundingClientRect().width);
  });

  it.each([[true], [false]])("gives the confirming button the danger look only when it destroys something: %s", async isDestructive => {
    void confirmations.confirmAsync(new Confirmation("Delete this note?", "It is deleted for good.", "Delete the note", isDestructive), closing.signal);
    await openedAsync();

    const looks = ["Confirm", "Cancel"].map(t => button(t).classList.contains("nol-button-danger"));
    expect(looks).toEqual([isDestructive, false]);
  });

  it.each<[string, () => Promise<void>]>([
    ["Cancel", async () => button("Cancel").click()],
    ["Enter, which presses the focused Cancel", async () => userEvent.keyboard("{Enter}")],
    ["Escape", async () => userEvent.keyboard("{Escape}")],
    ["the dialog's close button", async () => DomFixture.oneOf(document, ".nol-dialog-close", HTMLButtonElement).click()],
    ["the end of the module's window part", async () => closing.abort()]
  ])("answers no on %s", async (_, actAsync) => {
    const asked = confirmations.confirmAsync(question, closing.signal);
    await openedAsync();

    await actAsync();

    expect(await asked).toBe(false);
    await closedAsync();
  });

  it("answers no to a second question while one is open, and asks again once that is answered", async () => {
    const first = confirmations.confirmAsync(question, closing.signal);
    await openedAsync();

    const second = await confirmations.confirmAsync(new Confirmation("Delete all?", "All are deleted.", "Delete all"), new AbortController().signal);
    const held = [second, texts(".nol-dialog-title")];
    button("Confirm").click();
    const answered = await first;
    await closedAsync();
    const again = confirmations.confirmAsync(question, closing.signal);
    await openedAsync();
    button("Confirm").click();

    expect([held, answered, await again]).toEqual([[false, ["Delete this note?"]], true, true]);
  });

  it("lets neither a press on the dialog of a question that is over nor a key still held from it answer the next one", async () => {
    const first = confirmations.confirmAsync(question, closing.signal);
    await openedAsync();
    const old = button("Confirm");
    old.click();
    await first;
    const second = confirmations.confirmAsync(new Confirmation("Delete all?", "All are deleted.", "Delete all"), closing.signal);
    old.click();
    confirmations.answer(true, question);
    const isStillAsked = !Object.isNull(confirmations.question());
    await replacedAsync(old);
    const held = new KeyboardEvent("keydown", { key: "Enter", repeat: true, bubbles: true, cancelable: true });
    const pressed = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    const areTaken = [held, pressed].map(t => button("Cancel").dispatchEvent(t));
    button("Confirm").click();

    expect([isStillAsked, areTaken, await second]).toEqual([true, [false, true], true]);
  });

  it("asks nothing for a window part that has ended", async () => {
    closing.abort();

    expect([await confirmations.confirmAsync(question, closing.signal), confirmations.question()]).toEqual([false, null]);
  });
});
