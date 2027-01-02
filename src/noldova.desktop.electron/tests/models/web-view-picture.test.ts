/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { WebViewPicture } from "../../src/models/web-view-picture.js";
import { WebViewMenuParamsFixture } from "../fixtures/web-view-menu-params.fixture.js";

@TestClass
export class WebViewPictureTests {
  @TestMethod
  @TestData("image", true, "https://example.com/a.png", true)
  @TestData("image", true, "http://example.com/a.png", true)
  @TestData("image", true, "data:image/png;base64,AAAA", true)
  @TestData("image", true, "blob:https://example.com/1", true)
  @TestData("image", true, "file:///photos/a.png", false)
  @TestData("image", true, "", false)
  @TestData("image", false, "https://example.com/a.png", false)
  @TestData("video", true, "https://example.com/a.png", false)
  @TestData("canvas", true, "", false)
  public findsTheAddressOnlyOfAPictureThatLoadedFromTheWebOrThePage(mediaType: string, hasImageContents: boolean, srcURL: string, isFound: boolean): void {
    Assert.areEqual(isFound ? srcURL : null, WebViewPicture.findAddress(WebViewMenuParamsFixture.create({ mediaType, hasImageContents, srcURL })));
  }
}
