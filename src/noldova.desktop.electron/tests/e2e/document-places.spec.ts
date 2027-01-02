/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { Locator, Page } from "@playwright/test";

import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { ShellKeysFixture } from "./fixtures/shell-keys.fixture.ts";
import { TabContentFixture } from "./fixtures/tab-content.fixture.ts";

const guide = "document/notes.sections/guide";
const plan = "document/notes.sections/plan";

test.use({ mainProcessDataFiles: { "modules/notes/sections": String.empty } });

function tabOf(window: Page, key: string): Locator {
  return window.locator(`nol-tab[data-tab-key="${key}"]`);
}

function listOf(window: Page, key: string): Locator {
  return TabContentFixture.of(window, key).getByRole("region", { name: "Sections", exact: true });
}

function readSectionAsync(window: Page, key: string): Promise<number> {
  return listOf(window, key).evaluate(t => Math.round(t.scrollTop / (t.firstElementChild?.getBoundingClientRect().height ?? 1)));
}

async function scrollAsync(window: Page, key: string, section: number): Promise<void> {
  await listOf(window, key).evaluate((t, index) => {
    t.scrollTop = index * (t.firstElementChild?.getBoundingClientRect().height ?? 1);
  }, section);
}

async function expectPlaceAsync(window: Page, key: string, section: number): Promise<void> {
  await expect(tabOf(window, key)).toHaveAttribute("aria-selected", "true");
  await expect.poll(() => readSectionAsync(window, key)).toBe(section);
}

async function pressBackAsync(window: Page): Promise<void> {
  await window.keyboard.press(ShellKeysFixture.isMac ? "Meta+BracketLeft" : "Alt+ArrowLeft");
}

async function pressForwardAsync(window: Page): Promise<void> {
  await window.keyboard.press(ShellKeysFixture.isMac ? "Meta+BracketRight" : "Alt+ArrowRight");
}

test.describe("Back and Forward within a document", () => {
  test("return to where the person was before a jump, in the document, in the one it started from and in one closed since", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const content = await TabContentFixture.openAsync(window, guide);
    await scrollAsync(window, guide, 5);
    await content.getByRole("button", { name: "Go to section 20", exact: true }).click();
    await expectPlaceAsync(window, guide, 20);

    await pressBackAsync(window);
    await expectPlaceAsync(window, guide, 5);
    await mainProcess.checkpointAsync("document-places-back");
    await pressForwardAsync(window);
    await expectPlaceAsync(window, guide, 20);

    await scrollAsync(window, guide, 12);
    await content.getByRole("button", { name: "Go to section 30 of the plan", exact: true }).click();
    await expectPlaceAsync(window, plan, 30);
    await pressBackAsync(window);
    await expectPlaceAsync(window, guide, 12);
    await pressForwardAsync(window);
    await expectPlaceAsync(window, plan, 30);

    await scrollAsync(window, plan, 40);
    await tabOf(window, guide).click();
    await expectPlaceAsync(window, guide, 12);
    await pressBackAsync(window);
    await expectPlaceAsync(window, plan, 40);

    await scrollAsync(window, plan, 45);
    await tabOf(window, plan).focus();
    await window.keyboard.press("ControlOrMeta+KeyW");
    await expect(tabOf(window, plan)).toHaveCount(0);
    await expectPlaceAsync(window, guide, 12);
    await pressBackAsync(window);
    await expectPlaceAsync(window, plan, 45);
  });

  test("move nothing in another window that shows the same document", async ({ mainProcess }) => {
    const first = mainProcess.window;
    await expect(tabOf(first, guide)).toBeVisible();
    const opened = mainProcess.application.waitForEvent("window");
    await first.keyboard.press("ControlOrMeta+Shift+N");
    const second = await opened;
    for (const [window, section] of [[first, 5], [second, 8]] as const) {
      const content = await TabContentFixture.openAsync(window, guide);
      await scrollAsync(window, guide, section);
      await content.getByRole("button", { name: "Go to section 20", exact: true }).click();
      await expectPlaceAsync(window, guide, 20);
    }

    await first.bringToFront();
    await pressBackAsync(first);
    await expectPlaceAsync(first, guide, 5);

    await expectPlaceAsync(second, guide, 20);
    await second.bringToFront();
    await pressBackAsync(second);
    await expectPlaceAsync(second, guide, 8);
    await expectPlaceAsync(first, guide, 5);
  });
});
