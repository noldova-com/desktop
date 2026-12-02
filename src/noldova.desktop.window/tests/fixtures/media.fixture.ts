/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type {} from "@vitest/browser-playwright";
import { cdp } from "vitest/browser";

export class MediaFixture {
  public static readonly LAST_EMULATION: string = "noldova.media-fixture.last-emulation";
  private static readonly REDUCED_MOTION: string = "(prefers-reduced-motion: reduce)";

  public static async emulateAsync(features: readonly (readonly [string, string])[]): Promise<void> {
    await cdp().send("Emulation.setEmulatedMedia", { features: features.map(([name, value]) => ({ name, value })) });
    const { testPath, currentTestName } = expect.getState();
    sessionStorage.setItem(MediaFixture.LAST_EMULATION, `${testPath ?? "a spec file"} › ${currentTestName ?? "no test"}, with ${JSON.stringify(features)}`);
    document.body.getBoundingClientRect();
    await document.fonts.ready;
  }

  public static forceColorsAsync(value: string): Promise<void> {
    return MediaFixture.emulateAsync([["forced-colors", value]]);
  }

  public static checkMotion(): void {
    if (!matchMedia(MediaFixture.REDUCED_MOTION).matches)
      return;
    const last = sessionStorage.getItem(MediaFixture.LAST_EMULATION);
    throw new Error(`Reduced motion is on as this test starts, so its transitions won't run. ${Object.isNull(last)
      ? "No test emulated media in this page before it."
      : `The page's last media emulation was by ${last}.`}`);
  }
}
