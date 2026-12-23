/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { TestBed } from "@angular/core/testing";
import { userEvent } from "vitest/browser";

import { Confirmation } from "../../../../src/app/models/confirmation";
import { ConfirmationService } from "../../../../src/app/services/confirmation.service";
import { DomFixture } from "../../../fixtures/dom.fixture";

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

  it("shows the question with the focus on Cancel, and answers yes only on the button that says what it does", async () => {
    const asked = confirmations.confirmAsync(question, closing.signal);
    await openedAsync();
    const shown = [texts(".nol-dialog-title"), texts(".nol-confirmation-text"), texts(".nol-dialog-actions button")];

    button("Confirm").click();

    expect(await asked).toBe(true);
    await closedAsync();
    expect(shown).toEqual([["Delete this note?"], ["It is deleted for good."], ["Delete the note", "Cancel"]]);
    expect(confirmations.question()).toBeNull();
  });

  it("describes the dialog with the text, so a screen reader says what will happen", async () => {
    void confirmations.confirmAsync(question, closing.signal);
    await openedAsync();
    const text = DomFixture.oneOf(document, ".nol-confirmation-text", HTMLParagraphElement);

    expect(text.id).not.toBe(String.empty);
    expect(text.closest("[aria-describedby]")?.getAttribute("aria-describedby")).toBe(text.id);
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

  it("asks nothing for a window part that has ended", async () => {
    closing.abort();

    expect([await confirmations.confirmAsync(question, closing.signal), confirmations.question()]).toEqual([false, null]);
  });
});
