/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type Page, expect } from "@playwright/test";

import { PageBridgeFixture } from "./page-bridge.fixture.ts";

export class StartupsFixture {
  private static readonly RECONNECTION_TIMEOUT: number = 30_000;

  public static reconnections(count: number): string[] {
    return Array.from({ length: count }, () => ["Connecting", "Ready"]).flat();
  }

  public static async watchAsync(window: Page): Promise<void> {
    await PageBridgeFixture.evaluateAsync(window, t => {
      const states: string[] = [];
      t.onStartup(u => states.push(u.kind));
      globalThis.startups = states;
    });
  }

  public static readAsync(window: Page): Promise<string[]> {
    return window.evaluate(() => globalThis.startups ?? []);
  }

  public static async waitForReconnectionsAsync(window: Page, count: number): Promise<void> {
    await expect.poll(() => StartupsFixture.readAsync(window), { timeout: StartupsFixture.RECONNECTION_TIMEOUT }).toEqual(StartupsFixture.reconnections(count));
  }
}
