/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {} from "@vitest/browser-playwright";
import "@noldova/context.core";
import { cdp, userEvent } from "vitest/browser";

import { ProductName } from "../../../../src/app/models/product-name";
import { DomFixture } from "../../../fixtures/dom.fixture";
import { PointerFixture } from "../../../fixtures/pointer.fixture";
import { QuitFixture } from "../../../fixtures/quit.fixture";

describe("QuitDialogComponent", () => {
  let quit: QuitFixture;

  beforeEach(() => {
    quit = QuitFixture.start();
  });

  afterEach(async () => {
    await quit.endAsync();
  });

  function title(): string {
    return document.getElementById(QuitFixture.findDialog()?.getAttribute("aria-labelledby") ?? String.empty)?.textContent ?? String.empty;
  }

  function items(): string[] {
    return [...document.querySelectorAll(".nol-quit-list li")].map(t => t.textContent?.trim() ?? String.empty);
  }

  function buttons(): string[] {
    return [...document.querySelectorAll(".nol-dialog-actions button")].map(t => t.textContent?.trim() ?? String.empty);
  }

  function button(choice: string): HTMLButtonElement {
    return DomFixture.oneOf(document, `[data-nol-quit=${choice}]`, HTMLButtonElement);
  }

  it("asks what to do with the work in progress, with waiting as the focused choice, and passes on each answer", async () => {
    quit.bridge.askToQuit({ descriptions: ["Indexing the project", "Saving the notes"], isWaiting: false, isUpdate: false });
    await vi.waitFor(() => expect(document.activeElement).toBe(button("Wait")));

    const asked = [title(), items(), buttons(), document.querySelector(".nol-dialog-body")?.textContent?.includes("Wait for it to finish, or stop it now.")];
    await userEvent.keyboard("{Enter}");
    button("Stop").click();
    button("Cancel").click();
    await userEvent.keyboard("{Escape}");

    expect(asked).toEqual([
      "Work is still running",
      ["Indexing the project", "Saving the notes"],
      ["Cancel", "Stop the work and quit", "Wait, then quit"],
      true
    ]);
    expect(QuitFixture.findDialog()?.getAttribute("aria-modal")).toBe("true");
    expect(quit.bridge.quitAnswers).toEqual(["Wait", "Stop", "Cancel", "Cancel"]);
  });

  it("cancels from Close at the top right, while it asks and while it waits", async () => {
    quit.bridge.askToQuit({ descriptions: ["Indexing the project"], isWaiting: false, isUpdate: false });
    await vi.waitFor(() => expect(document.activeElement).toBe(button("Wait")));
    const asking = document.querySelector<HTMLButtonElement>(".nol-dialog-header .nol-dialog-close");
    asking?.click();
    quit.bridge.askToQuit({ descriptions: ["Indexing the project"], isWaiting: true, isUpdate: false });
    await vi.waitFor(() => expect(document.activeElement).toBe(button("Cancel")));
    const waiting = document.querySelector<HTMLButtonElement>(".nol-dialog-header .nol-dialog-close");
    waiting?.click();

    expect([asking?.getAttribute("aria-label"), waiting?.getAttribute("aria-label")]).toEqual(["Close", "Close"]);
    expect(quit.bridge.quitAnswers).toEqual(["Cancel", "Cancel"]);
  });

  it("waits with the list the main process keeps current, moves focus to Cancel and lists at most five pieces of work", async () => {
    quit.bridge.askToQuit({ descriptions: ["Indexing the project"], isWaiting: false, isUpdate: false });
    await vi.waitFor(() => expect(document.activeElement).toBe(button("Wait")));

    quit.bridge.askToQuit({ descriptions: ["Indexing the project"], isWaiting: true, isUpdate: false });
    await vi.waitFor(() => expect(document.activeElement).toBe(button("Cancel")));
    const waiting = [title(), buttons(), document.querySelector(".nol-quit-text")?.textContent?.trim()];
    quit.bridge.askToQuit({ descriptions: ["One", "Two", "Three", "Four", "Five", "Six", "Seven"], isWaiting: true, isUpdate: false });
    await vi.waitFor(() => expect(items().length).toBe(6));

    expect(waiting).toEqual(["Waiting for the work to finish", ["Cancel", "Stop the work and quit"], "Noldova Desktop Sample quits when this work finishes:"]);
    expect(items()).toEqual(["One", "Two", "Three", "Four", "Five", "and 2 more"]);
    expect(document.activeElement).toBe(button("Cancel"));
    expect(document.querySelectorAll("[role=dialog]").length).toBe(1);
  });

  it("names the app by the name it started the window with, while it asks and while it waits", async () => {
    const started = ProductName.current;
    ProductName.use("Example Product");
    try {
      quit.bridge.askToQuit({ descriptions: ["Indexing the project"], isWaiting: false, isUpdate: false });
      await vi.waitFor(() => expect(document.activeElement).toBe(button("Wait")));
      const asking = document.querySelector(".nol-quit-text")?.textContent?.trim();
      quit.bridge.askToQuit({ descriptions: ["Indexing the project"], isWaiting: true, isUpdate: false });
      await vi.waitFor(() => expect(document.activeElement).toBe(button("Cancel")));

      expect([asking, document.querySelector(".nol-quit-text")?.textContent?.trim()])
        .toEqual(["Example Product is still working on:", "Example Product quits when this work finishes:"]);
    }
    finally {
      ProductName.use(started);
    }
  });

  it.each([
    [false, "QuitNow", "Cancel"],
    [true, "Cancel", "QuitNow"]
  ])("says why the app isn't closed yet, with the choice that loses nothing in front (loses text: %s)", async (losesText, first, other) => {
    quit.bridge.askToQuit({ descriptions: [], isWaiting: false, isUpdate: false, notice: { title: "It can't quit yet", paragraphs: ["It's very busy.", "You can wait."], quitText: "Quit now", losesText } });
    await vi.waitFor(() => expect(document.activeElement).toBe(button(first)));

    const shown = [title(), [...document.querySelectorAll(".nol-quit-text")].map(t => t.textContent?.trim()), buttons()];
    await userEvent.keyboard("{Enter}");
    button(other).click();
    await userEvent.keyboard("{Escape}");
    document.querySelector<HTMLButtonElement>(".nol-dialog-header .nol-dialog-close")?.click();

    expect(shown).toEqual(["It can't quit yet", ["It's very busy.", "You can wait."], ["Cancel", "Quit now"]]);
    expect([button(first), button(other)].map(t => t.classList.contains("nol-button-secondary"))).toEqual([false, true]);
    expect(quit.bridge.quitAnswers).toEqual([first, other, "Cancel", "Cancel"]);
  });

  describe("when the question changes under a held press", () => {
    const keys: Readonly<Record<string, object>> = {
      Space: { key: " ", code: "Space", windowsVirtualKeyCode: 32 },
      Enter: { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 }
    };
    const tell = (number: number): void => quit.bridge.askToQuit({
      descriptions: [], isWaiting: false, isUpdate: false, number, notice: { title: "Quit?", paragraphs: [`Text ${number} isn't saved.`], quitText: "Quit anyway", losesText: true }
    });

    async function changeAsync(): Promise<void> {
      const old = QuitFixture.findDialog();
      tell(2);
      await vi.waitFor(() => expect([old?.isConnected, document.querySelector(".nol-quit-text")?.textContent, document.activeElement === button("Cancel")]).toEqual([false, "Text 2 isn't saved.", true]));
    }

    async function pressAfreshAsync(): Promise<readonly number[]> {
      const held = [...quit.bridge.quitNumbers];
      button("QuitNow").click();
      await vi.waitFor(() => expect(quit.bridge.quitNumbers).toEqual([...held, 2]));
      return held;
    }

    beforeEach(async () => {
      tell(1);
      await vi.waitFor(() => expect(document.activeElement).toBe(button("Cancel")));
      button("QuitNow").focus();
    });

    it.each([["Space", " ", []], ["Enter", "\r", [1]]])("keeps the new question open while %s stays down and comes up, until a fresh press", async (code, text, answered) => {
      await cdp().send("Input.dispatchKeyEvent", { type: "keyDown", text, ...keys[code] });
      await changeAsync();
      await cdp().send("Input.dispatchKeyEvent", { type: "keyDown", text, autoRepeat: true, ...keys[code] });
      await cdp().send("Input.dispatchKeyEvent", { type: "keyUp", ...keys[code] });

      expect(await pressAfreshAsync()).toEqual(answered);
      expect(quit.bridge.quitAnswers.at(-1)).toBe("QuitNow");
      expect(quit.bridge.quitAnswers).not.toContain("Cancel");
    });

    it("keeps the new question open when a held pointer comes up on it, until a fresh press", async () => {
      const spot = button("QuitNow").getBoundingClientRect();
      const [x, y] = [spot.x + spot.width / 2, spot.y + spot.height / 2];
      let presses = 0;
      button("QuitNow").addEventListener("pointerdown", () => presses++);

      await PointerFixture.sendAsync("mousePressed", x, y, "left", 1);
      await vi.waitFor(() => expect(presses).toBe(1));
      await changeAsync();
      await PointerFixture.sendAsync("mouseReleased", x, y, "left", 0);

      expect(await pressAfreshAsync()).toEqual([]);
    });
  });

  it("asks the same question before an update, with choices that name the update", async () => {
    quit.bridge.askToQuit({ descriptions: ["Indexing the project (/work/data)"], isWaiting: false, isUpdate: true });
    await vi.waitFor(() => expect(document.activeElement).toBe(button("Wait")));
    const asked = [title(), items(), buttons()];

    quit.bridge.askToQuit({ descriptions: ["Indexing the project (/work/data)"], isWaiting: true, isUpdate: true });
    await vi.waitFor(() => expect(document.activeElement).toBe(button("Cancel")));

    expect(asked).toEqual(["Work is still running", ["Indexing the project (/work/data)"], ["Cancel", "Stop the work and update", "Wait, then update"]]);
    expect([title(), buttons(), document.querySelector(".nol-quit-text")?.textContent?.trim()]).toEqual([
      "Waiting for the work to finish", ["Cancel", "Stop the work and update"], "Noldova Desktop Sample updates when this work finishes:"
    ]);
  });
});
