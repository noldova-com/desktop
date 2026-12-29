/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { TestBed } from "@angular/core/testing";

import { LostFontService } from "../../../src/app/services/lost-font.service";

describe("LostFontService", () => {
  let style: HTMLStyleElement;
  let stop: () => void = () => undefined;

  beforeEach(() => {
    style = document.createElement("style");
    style.textContent = `.lost-font { color: red; }
      @font-face { font-family: "Lost Face"; font-weight: 700; src: url("data:font/woff2;base64,AAAA"); }
      @font-face { font-family: "Kept Face"; src: url("data:font/woff2;base64,AAAA"); }`;
    document.head.append(style);
  });

  afterEach(() => {
    stop();
    style.remove();
  });

  function faceOf(family: string): FontFace {
    const face = [...document.fonts].find(t => t.family.includes(family));
    if (face === undefined)
      throw new Error(`The page has no face of ${family}.`);
    return face;
  }

  async function failAsync(face: FontFace): Promise<void> {
    const failed = new Promise<void>(resolve => document.fonts.addEventListener("loadingerror", () => resolve(), { once: true }));
    await face.load().catch(() => face);
    await failed;
  }

  for (const [when, isEarly] of [["before", true], ["after", false]] as const)
    it(`asks once more for a font that failed ${when} it listens, and keeps the other rules in their order`, async () => {
      const lost = faceOf("Lost Face");
      if (isEarly)
        await failAsync(lost);
      stop = TestBed.inject(LostFontService).listen();
      if (!isEarly)
        await failAsync(lost);

      const again = faceOf("Lost Face");
      const state = [again === lost, again.status, again.weight, [...style.sheet?.cssRules ?? []].map(t => /lost-font|Lost Face|Kept Face/.exec(t.cssText)?.at(0))];
      await failAsync(again);

      expect(state).toEqual([false, "unloaded", "700", ["lost-font", "Lost Face", "Kept Face"]]);
      expect([faceOf("Lost Face") === again, again.status]).toEqual([true, "error"]);
    });

  it("asks for none once the window closes", async () => {
    const lost = faceOf("Lost Face");
    TestBed.inject(LostFontService).listen()();

    await failAsync(lost);

    expect(faceOf("Lost Face")).toBe(lost);
  });
});
