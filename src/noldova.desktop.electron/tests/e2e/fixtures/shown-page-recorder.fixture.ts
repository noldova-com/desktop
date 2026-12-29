/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Page } from "@playwright/test";

const HOLD_LIMIT: number = 60_000;

export class ShownPageRecorderFixture {
  private readonly window: Page;

  private constructor(window: Page) {
    this.window = window;
  }

  public static async startAsync(window: Page, groupKey: string): Promise<ShownPageRecorderFixture> {
    await window.evaluate(([key, limit]) => {
      globalThis.desktopTabHoldLimit = limit;
      const frames: string[] = globalThis.shownPages = [];
      const group = document.querySelector(`[data-tab-content="${key}"]`)?.closest("nol-tab-group");
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = () => {
        const selected = group?.querySelector("nol-tab[aria-selected=true]")?.getAttribute("data-tab-key") ?? "none";
        const pages = [...group?.querySelectorAll("[data-tab-content]") ?? []]
          .filter(t => t.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && t.querySelector("[data-fixture-content], nol-notes-feed") !== null)
          .map(t => t.getAttribute("data-tab-content"));
        const frame = `${selected} shows ${pages.join(" and ") || "nothing"}`;
        if (frames.at(-1) !== frame)
          frames.push(frame);
      };
      const read = (): void => {
        port2.postMessage(null);
        requestAnimationFrame(read);
      };
      requestAnimationFrame(read);
    }, [groupKey, HOLD_LIMIT] as const);
    return new ShownPageRecorderFixture(window);
  }

  public readAsync(): Promise<readonly string[]> {
    return this.window.evaluate(() => globalThis.shownPages ?? []);
  }

  public takeAsync(): Promise<readonly string[]> {
    return this.window.evaluate(() => globalThis.shownPages?.splice(0) ?? []);
  }
}
