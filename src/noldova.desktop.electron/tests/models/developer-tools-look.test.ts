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

import { DeveloperToolsLook } from "../../src/models/developer-tools-look.js";
import { Resources } from "../../src/resources.js";
import { DeveloperToolsLookFixture } from "../fixtures/developer-tools-look.fixture.js";

@TestClass
export class DeveloperToolsLookTests {
  @TestMethod
  public setsOnlyVariablesOfTheToolsWithTheAppsColorsAndFonts(): void {
    const look = DeveloperToolsLookFixture.create();
    const styles = look.toStyles();
    const set = [...styles.matchAll(/([^\s:]+): ([^;]+);/gu)];

    Assert.areEqual("rgb(16, 32, 48)", look.background);
    Assert.areEqual("Garden Sans", look.faces.map(t => t.family).join(","));
    Assert.isTrue(styles.startsWith(":root, body, :host { "));
    Assert.isTrue(set.every(t => t[1]?.startsWith("--") === true && t[2]?.endsWith(" !important") === true));
    Assert.isTrue(styles.includes("--sys-color-cdt-base-container: rgb(16, 32, 48) !important;"));
    Assert.isTrue(styles.includes("--sys-color-token-keyword: rgba(200, 100, 50, 0.5) !important;"));
    for (const name of ["hover-on-subtle", "hover-on-prominent", "focus-highlight"])
      Assert.isTrue(styles.includes(`--sys-color-state-${name}: color-mix(in srgb, rgba(200, 100, 50, 0.5) 7%, transparent) !important;`));
    Assert.isTrue(styles.includes("--default-font-family: \"Garden Sans\", sans-serif !important;"));
    Assert.isTrue(styles.includes("--source-code-font-family: \"Garden Mono\", monospace !important;"));
    Assert.isTrue(styles.includes("--source-code-font-size: 12px !important;"));
  }

  @TestMethod
  public setsEachVariableOfTheToolsOnce(): void {
    const names = [...Resources.developerToolsColors.values(), Resources.developerToolsOverlays,
      Resources.developerToolsFonts, Resources.developerToolsCodeFonts, Resources.developerToolsCodeSizes].flat();

    Assert.areEqual(names.length, new Set(names).size);
  }

  @TestMethod
  @TestData("panel", "red; } body { display: none")
  @TestData("text", "")
  public refusesAColorThatIsNotPlain(name: string, color: string): void {
    const json = DeveloperToolsLookFixture.createJson();
    const look = DeveloperToolsLookFixture.create();

    Assert.throws(() => new DeveloperToolsLook(new Map([...look.colors, [name, color]]), look.font, look.codeFont, []), ArgumentException);
    Assert.throws(() => new DeveloperToolsLook(new Map(), look.font, look.codeFont, []), ArgumentException);
    Assert.throws(() => DeveloperToolsLook.fromJson({ ...json, colors: { ...Object.fromEntries(look.colors), [name]: color } }), JsonException);
  }

  @TestMethod
  public refusesAFontThatIsNotPlainAndALookThatLacksAPart(): void {
    const json = DeveloperToolsLookFixture.createJson();

    Assert.throws(() => DeveloperToolsLook.fromJson({ ...json, font: "serif; color: red" }), JsonException);
    Assert.throws(() => DeveloperToolsLook.fromJson({ ...json, codeFont: "" }), JsonException);
    Assert.throws(() => DeveloperToolsLook.fromJson({ ...json, colors: {} }), JsonException);
    Assert.throws(() => DeveloperToolsLook.fromJson({ ...json, faces: ["Garden"] }), JsonException);
    Assert.throws(() => DeveloperToolsLook.fromJson("look"), JsonException);
  }
}
