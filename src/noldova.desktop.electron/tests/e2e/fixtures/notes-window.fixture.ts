/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { type Locator, type Page, expect } from "@playwright/test";

import type { MainProcessFixture } from "./main-process.fixture.ts";

export class NotesWindowFixture {
  private static readonly CLOSE: string = "ControlOrMeta+KeyW";
  private static readonly CLOSED_BY_SECOND_PRESS: string = "note 1 after 2 presses";
  private static readonly TARGET_CLOSED: string = "Target page, context or browser has been closed";

  public static noteOf(window: Page, id: number): Locator {
    return window.locator(`nol-tab[data-tab-key="document/notes.note/${id}"]`);
  }

  public static async closeNotesAsync(mainProcess: MainProcessFixture, window: Page): Promise<void> {
    const before = await NotesWindowFixture.readLastClosedAsync(mainProcess);
    const closed = window.waitForEvent("close");
    await NotesWindowFixture.noteOf(window, 2).focus();
    await window.keyboard.press(NotesWindowFixture.CLOSE);
    await expect(NotesWindowFixture.noteOf(window, 2)).toHaveCount(0);
    await NotesWindowFixture.noteOf(window, 1).focus();
    const pressed = window.keyboard.press(NotesWindowFixture.CLOSE).catch((error: unknown) => {
      if (!(error instanceof Error) || !error.message.includes(NotesWindowFixture.TARGET_CLOSED))
        throw error;
    });
    await Promise.all([closed, pressed]);
    expect(await NotesWindowFixture.readLastClosedAsync(mainProcess)).toEqual([...before, NotesWindowFixture.CLOSED_BY_SECOND_PRESS]);
  }

  private static async readLastClosedAsync(mainProcess: MainProcessFixture): Promise<readonly string[]> {
    const file = path.join(mainProcess.dataDirectory, "modules", "notes", "last-closed.txt");
    return existsSync(file) ? (await readFile(file, "utf8")).trimEnd().split("\n") : [];
  }
}
