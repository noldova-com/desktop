/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { KeyChord, ShellKeys } from "@noldova/desktop.protocol";

@TestClass
export class ShellKeysTests {
  @TestMethod
  public listsNoldovaDesktopsDefaultKeysWithTheirCommandsOnEachPlatform(): void {
    const standard = ShellKeys.list("win32").map(([key, command]) => `${key.text} ${command}`);
    const mac = ShellKeys.list("darwin").map(([key, command]) => `${key.text} ${command}`);

    Assert.areEqual(16, standard.length);
    Assert.areEqual(16, mac.length);
    Assert.isTrue(standard.includes("Mod+K desktop.search") && standard.includes("Alt+ArrowLeft desktop.goBack") && standard.includes("Ctrl+PageDown desktop.nextTab")
      && standard.includes("Mod+Shift+Quote desktop.maximizeDock"), standard.join());
    Assert.isTrue(mac.includes("Mod+BracketLeft desktop.goBack") && mac.includes("Mod+Alt+ArrowRight desktop.nextTab") && mac.includes("Mod+Shift+Quote desktop.maximizeDock"), mac.join());
    Assert.areEqual([...standard, "Mod+Q desktop.quit"].join(), ShellKeys.list("linux").map(([key, command]) => `${key.text} ${command}`).join());
    Assert.areEqual("Ctrl+Shift+Period", ShellKeys.stopAgentControl.text);
  }

  @TestMethod
  public listsTheDefaultKeysAFocusedPageKeepsApartFromTheOthers(): void {
    const keys = (platform: string): string => ShellKeys.pageFirst(platform).map(([key, command]) => `${key.text} ${command}`).join();

    Assert.areEqual("Mod+Slash desktop.showShortcuts", keys("win32"));
    Assert.areEqual(keys("win32"), keys("darwin"));
    Assert.isFalse(ShellKeys.has(KeyChord.parse("Mod+Slash"), "win32") || ShellKeys.has(KeyChord.parse("Mod+Slash"), "darwin"));
  }

  @TestMethod
  public listsTheDefaultKeysAPaneMayDeclareApartFromTheOthers(): void {
    const keys = (platform: string): string => ShellKeys.declarable(platform).map(([key, command]) => `${key.text} ${command}`).join();

    Assert.areEqual("F6 desktop.focusNextRegion,Shift+F6 desktop.focusPreviousRegion", keys("win32"));
    Assert.areEqual(keys("win32"), keys("darwin"));
    Assert.isFalse(["F6", "Shift+F6"].some(t => ShellKeys.has(KeyChord.parse(t), "linux") || ShellKeys.has(KeyChord.parse(t), "darwin")));
  }

  @TestMethod
  public keepsModF6AndModShiftF6ForTheRegionsOnEveryPlatformWhereNoPaneMayDeclareThem(): void {
    const keys = (platform: string): string => ShellKeys.list(platform).filter(([, command]) => command.endsWith("Region")).map(([key, command]) => `${key.text} ${command}`).join();

    Assert.areEqual("Mod+F6 desktop.focusNextRegion,Mod+Shift+F6 desktop.focusPreviousRegion", keys("win32"));
    Assert.areEqual(keys("win32"), keys("darwin"));
    Assert.areEqual("true,false,true,false", ["Ctrl+F6", "Ctrl+Shift+F6"].flatMap(t => [ShellKeys.has(KeyChord.parse(t), "linux"), ShellKeys.has(KeyChord.parse(t), "darwin")]).join(","));
    Assert.areEqual("true,true", ["Mod+F6", "Mod+Shift+F6"].map(t => ShellKeys.has(KeyChord.parse(t), "darwin")).join(","));
  }

  @TestMethod
  public knowsADefaultKeyOrTheStopKeyByItsPlatformsMeaning(): void {
    const has = (text: string, platform: string): boolean => ShellKeys.has(KeyChord.parse(text), platform);

    Assert.isTrue(has("Mod+Shift+P", "win32") && has("Mod+Shift+P", "darwin"));
    Assert.isTrue(has("Ctrl+B", "linux"));
    Assert.isFalse(has("Ctrl+B", "darwin"));
    Assert.isTrue(has("Alt+ArrowLeft", "win32"));
    Assert.isFalse(has("Alt+ArrowLeft", "darwin"));
    Assert.isTrue(has("Mod+BracketLeft", "darwin"));
    Assert.isFalse(has("Mod+BracketLeft", "win32"));
    Assert.isTrue(has("Ctrl+Shift+Period", "win32") && has("Ctrl+Shift+Period", "darwin"));
    Assert.isFalse(has("Mod+Shift+Period", "darwin"));
    Assert.areEqual("true,false,false", ["linux", "win32", "darwin"].map(t => has("Ctrl+Q", t)).join(","));
    Assert.isFalse(has("Mod+R", "win32") || has("Mod+R", "darwin"));
  }
}
