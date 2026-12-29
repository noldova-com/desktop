/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { TestBed } from "@angular/core/testing";

import { LostFontService } from "../../../src/app/services/lost-font.service";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";

describe("LostFontService", () => {
  let style: HTMLStyleElement;
  let stop: () => void = () => undefined;
  let bridge: PreloadBridgeFixture;

  beforeEach(() => {
    bridge = PreloadBridgeFixture.install();
    style = document.createElement("style");
    style.textContent = `.lost-font { color: red; }
      @font-face { font-family: "Lost Face"; font-weight: 700; src: url("data:font/woff2;base64,AAAA"); }
      @font-face { font-family: "Kept Face"; src: url("data:font/woff2;base64,AAAA"); }`;
    document.head.append(style);
  });

  afterEach(() => {
    stop();
    style.remove();
    PreloadBridgeFixture.remove();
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
      expect(bridge.errorsLogged).toEqual([[null, "The window's page lost the font Lost Face, so it asks for it once more."]]);
    });

  it("asks once more for each face of a family that fails, also later than another, and logs each family once", async () => {
    style.textContent = `@font-face { font-family: "Lost Face"; src: url("data:font/woff2;base64,AAAA"); }
      @font-face { font-family: "Lost Face"; font-style: italic; src: url("data:font/woff2;base64,AAAA"); }
      @font-face { font-family: "Lost Face"; font-weight: 700; unicode-range: U+41-5A; src: url("data:font/woff2;base64,AAAA"); }
      @font-face { font-family: "Other Face"; src: url("data:font/woff2;base64,AAAA"); }`;
    const faces = (): FontFace[] => [...document.fonts].filter(t => t.family.includes("Lost Face"));
    const at = (index: number): FontFace => {
      const face = faces().at(index);
      if (face === undefined)
        throw new Error(`The family has no face ${index}.`);
      return face;
    };
    stop = TestBed.inject(LostFontService).listen();

    const answers: (readonly boolean[])[] = [];
    for (const index of [0, 1, 2]) {
      const first = at(index);
      await failAsync(first);
      const second = at(index);
      await failAsync(second);
      answers.push([second !== first, at(index) === second]);
    }

    await failAsync(faceOf("Other Face"));

    expect(answers).toEqual([[true, true], [true, true], [true, true]]);
    expect(bridge.errorsLogged).toEqual(["Lost Face", "Other Face"].map(t => [null, `The window's page lost the font ${t}, so it asks for it once more.`]));
  });

  it("logs nothing and leaves the rules while no font fails", () => {
    const kept = faceOf("Kept Face");

    stop = TestBed.inject(LostFontService).listen();

    expect([faceOf("Kept Face") === kept, bridge.errorsLogged]).toEqual([true, []]);
  });

  it("asks for none once the window closes", async () => {
    const lost = faceOf("Lost Face");
    TestBed.inject(LostFontService).listen()();

    await failAsync(lost);

    expect(faceOf("Lost Face")).toBe(lost);
  });
});
