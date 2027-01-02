/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import type { IWebViewMenuParams } from "@noldova/desktop.electron";

import { WebViewPicture } from "../../src/models/web-view-picture.js";
import { WebViewMenuParamsFixture } from "../fixtures/web-view-menu-params.fixture.js";

@TestClass
export class WebViewPictureTests {
  private static readonly PAGE: string = "https://one:two@example.com/album?day=1#top";

  @TestMethod
  @TestData("https://example.com/a.png", "strict-origin-when-cross-origin", "https://example.com/album?day=1")
  @TestData("https://example.com/a.png", "same-origin", "https://example.com/album?day=1")
  @TestData("https://example.com/a.png", "origin", "https://example.com/")
  @TestData("https://example.com/a.png", "no-referrer", "null")
  @TestData("https://cdn.example/a.png", "unsafe-url", "https://example.com/")
  @TestData("https://cdn.example/a.png", "strict-origin", "https://example.com/")
  @TestData("https://cdn.example/a.png", "same-origin", "null")
  @TestData("http://cdn.example/a.png", "default", "null")
  @TestData("data:image/png;base64,AAAA", "default", "null")
  @TestData("blob:https://example.com/1", "default", "null")
  public tellsThePicturesServerNoMoreOfThePageThanThePageDoes(address: string, referrerPolicy: string, expected: string): void {
    const picture = WebViewPictureTests.read({ srcURL: address, referrerPolicy });

    Assert.areEqual(`${address} ${expected}`, `${String(picture?.address)} ${String(picture?.referrer)}`);
  }

  @TestMethod
  public tellsTheFramesAddressAndNoneOfAFrameWithoutAnAddressOfTheWeb(): void {
    const frames = ["https://frame.example/inner", "about:srcdoc", "no address"].map(t => WebViewPictureTests.read({ frameURL: t })?.referrer);

    Assert.areEqual("https://frame.example/,null,null", frames.map(t => String(t)).join(","));
  }

  @TestMethod
  public leavesOutWhatIsNoPictureOfTheWeb(): void {
    const others: readonly Partial<IWebViewMenuParams>[] = [
      { mediaType: "canvas", srcURL: String.empty }, { mediaType: "video" }, { hasImageContents: false }, { srcURL: String.empty }, { srcURL: "file:///photos/a.png" }
    ];

    Assert.isTrue(others.every(t => Object.isNull(WebViewPictureTests.read(t))));
  }

  private static read(params: Partial<IWebViewMenuParams>): WebViewPicture | null {
    return WebViewPicture.read(WebViewMenuParamsFixture.create({
      pageURL: WebViewPictureTests.PAGE, mediaType: "image", hasImageContents: true, srcURL: "https://example.com/a.png", ...params
    }));
  }
}
