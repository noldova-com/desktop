/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { Resources } from "../src/resources.js";
import { DeveloperToolsPreloadFixture } from "./fixtures/developer-tools-preload.fixture.js";

@TestClass
export class DeveloperToolsPreloadTests {
  @TestMethod
  public addsTheAppsFontsToTheToolsBeforeTheyDraw(): void {
    const preload = new DeveloperToolsPreloadFixture();

    preload.load([{ family: "Garden Sans", weight: "100 900", style: "normal", bytes: new Uint8Array([1, 2]) },
      { family: "Garden Mono", weight: "700", style: "italic", bytes: new Uint8Array([3]) }]);

    Assert.areEqual(Resources.developerToolsFontsChannel, preload.asked.join(","));
    Assert.areEqual("Garden Sans 1/2 100 900 normal,Garden Mono 3 700 italic", preload.added.join(","));
    Assert.areEqual(2, preload.loads);
  }

  @TestMethod
  public addsNothingForAnAnswerThatIsNoListOrAnEntryThatIsNoFont(): void {
    const font = { family: "Garden Sans", weight: "400", style: "normal", bytes: new Uint8Array([1]) };
    const answers: readonly unknown[] = [null, "fonts", [null, "font", {}, { family: "Garden" },
      { family: "Garden", weight: "400" }, { family: "Garden", weight: "400", style: "normal" }],
      [{ ...font, family: 1 }, { ...font, weight: 400 }, { ...font, style: null }, { ...font, bytes: "bytes" }]];

    const added = answers.map(answer => {
      const preload = new DeveloperToolsPreloadFixture();
      preload.load(answer);
      return preload.added.length;
    });

    Assert.areEqual("0,0,0,0", added.join(","));
  }
}
