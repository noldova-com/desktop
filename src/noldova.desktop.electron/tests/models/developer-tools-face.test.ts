/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentException } from "@noldova/context.exceptions";
import { JsonException } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { DeveloperToolsFace } from "../../src/models/developer-tools-face.js";

@TestClass
export class DeveloperToolsFaceTests {
  @TestMethod
  public writesTheFontItReads(): void {
    const json = { family: "Garden Sans", weight: "100 900", style: "italic", address: "app://sample/garden-sans.woff2" };

    Assert.areEqual(JSON.stringify(json), JSON.stringify(DeveloperToolsFace.fromJson(json).toJson()));
  }

  @TestMethod
  @TestData("Garden; color: red", "400", "normal", "app://sample/a.woff2")
  @TestData("Garden", "400}", "normal", "app://sample/a.woff2")
  @TestData("Garden", "400", "", "app://sample/a.woff2")
  @TestData("Garden", "400", "normal", " ")
  public refusesATextThatCouldBeMoreThanAFontsOrNoAddress(family: string, weight: string, style: string, address: string): void {
    Assert.throws(() => new DeveloperToolsFace(family, weight, style, address), ArgumentException);
    Assert.throws(() => DeveloperToolsFace.fromJson({ family, weight, style, address }), JsonException);
  }

  @TestMethod
  @TestData("app://sample/fonts/a.woff2", "app://sample/index.html", true)
  @TestData("app://other/a.woff2", "app://sample/index.html", false)
  @TestData("https://sample/a.woff2", "app://sample/index.html", false)
  @TestData("a.woff2", "app://sample/index.html", false)
  @TestData("app://sample/a.woff2", "", false)
  public isServedOnlyWithAPageOfItsOwnSchemeAndHost(address: string, page: string, isServed: boolean): void {
    Assert.areEqual(isServed, DeveloperToolsFace.isServedWith(address, page));
  }
}
