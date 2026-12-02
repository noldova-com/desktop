/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {} from "@vitest/browser-playwright";
import { cdp } from "vitest/browser";

import { MediaFeature } from "./media-feature";

export class MediaFixture {
  private static readonly PINNED: readonly MediaFeature[] = [new MediaFeature("prefers-reduced-motion", "no-preference")];

  public static async emulateAsync(features: readonly MediaFeature[]): Promise<void> {
    const named = new Set(features.map(t => t.name));
    const all = [...MediaFixture.PINNED.filter(t => !named.has(t.name)), ...features];
    await cdp().send("Emulation.setEmulatedMedia", { features: all.map(t => ({ name: t.name, value: t.value })) });
    document.body.getBoundingClientRect();
    await document.fonts.ready;
  }

  public static forceColorsAsync(value: string): Promise<void> {
    return MediaFixture.emulateAsync([new MediaFeature("forced-colors", value)]);
  }
}
