/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { MediaFixture } from "./media.fixture";

describe("MediaFixture", () => {
  it("returns from each switch of forced colors with the kit's fonts loaded and text laid out in them, as wide as before the switch", async () => {
    const text = document.body.appendChild(document.createElement("span"));
    text.style.fontFamily = "var(--nol-font-sans)";
    text.style.fontSize = "0.75rem";
    text.textContent = "Chats 3 Messages 1 Commands 2";
    const measure = (): readonly unknown[] => [text.getBoundingClientRect().width, document.fonts.status];
    try {
      const before = measure();
      await MediaFixture.forceColorsAsync("active");
      const forced = measure();
      await MediaFixture.forceColorsAsync("none");

      expect([forced, measure()]).toEqual([before, before]);
      expect(before[1]).toBe("loaded");
    }
    finally {
      text.remove();
      await MediaFixture.forceColorsAsync("none");
    }
  });

  it("fails a test that starts with reduced motion on, naming the test whose emulation turned it on", async () => {
    try {
      await MediaFixture.emulateAsync([["prefers-reduced-motion", "reduce"]]);
      const { testPath, currentTestName } = expect.getState();

      expect(() => MediaFixture.checkMotion()).toThrow(new Error("Reduced motion is on as this test starts, so its transitions won't run. "
        + `The page's last media emulation was by ${testPath} › ${currentTestName}, with [["prefers-reduced-motion","reduce"]].`));
    }
    finally {
      await MediaFixture.emulateAsync([]);
    }
  });

  it("fails a test that starts with reduced motion on, saying no test emulated media when none did in the page", async () => {
    try {
      await MediaFixture.emulateAsync([["prefers-reduced-motion", "reduce"]]);
      sessionStorage.removeItem(MediaFixture.LAST_EMULATION);

      expect(() => MediaFixture.checkMotion()).toThrow(new Error("Reduced motion is on as this test starts, so its transitions won't run. No test emulated media in this page before it."));
    }
    finally {
      await MediaFixture.emulateAsync([]);
    }
  });

  it("lets a test start once the emulation of reduced motion before it ended", async () => {
    await MediaFixture.emulateAsync([["prefers-reduced-motion", "reduce"]]);
    await MediaFixture.emulateAsync([]);

    expect(() => MediaFixture.checkMotion()).not.toThrow();
    expect(matchMedia("(prefers-reduced-motion: reduce)").matches).toBe(false);
  });
});
