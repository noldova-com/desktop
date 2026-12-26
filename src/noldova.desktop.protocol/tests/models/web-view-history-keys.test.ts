/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { WebViewHistoryKeys } from "@noldova/desktop.protocol";

@TestClass
export class WebViewHistoryKeysTests {
  @TestMethod
  @TestData("win32", "Alt+ArrowLeft,Alt+ArrowRight")
  @TestData("linux", "Alt+ArrowLeft,Alt+ArrowRight")
  @TestData("darwin", "Mod+BracketLeft,Mod+BracketRight")
  public listsTheKeyBackAndThenTheKeyForwardOfEachPlatform(platform: string, keys: string): void {
    Assert.areEqual(keys, WebViewHistoryKeys.keysOn(platform).map(t => t.text).join(","));
  }

  @TestMethod
  @TestData("win32", "ArrowLeft", true, false, "Back")
  @TestData("linux", "ArrowRight", true, false, "Forward")
  @TestData("win32", "ArrowLeft", false, false, null)
  @TestData("win32", "BracketLeft", false, true, null)
  @TestData("darwin", "BracketLeft", false, true, "Back")
  @TestData("darwin", "BracketRight", false, true, "Forward")
  @TestData("darwin", "ArrowLeft", true, false, null)
  public findsWhatAPressAsksForOnItsPlatform(platform: string, code: string, altKey: boolean, metaKey: boolean, action: string | null): void {
    const key = code === "BracketLeft" ? "[" : code === "BracketRight" ? "]" : code;

    Assert.areEqual(action, WebViewHistoryKeys.find({ key, code, ctrlKey: false, altKey, shiftKey: false, metaKey }, platform));
  }
}
