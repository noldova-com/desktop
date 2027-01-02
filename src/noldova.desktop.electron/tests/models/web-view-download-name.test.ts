/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { WebViewDownloadName } from "../../src/models/web-view-download-name.js";

@TestClass
export class WebViewDownloadNameTests {
  @TestMethod
  @TestData("photo.png", "image/png", "photo.png")
  @TestData("photo.JPEG", "image/jpeg", "photo.JPEG")
  @TestData("photo", "image/png; charset=binary", "photo.png")
  @TestData("photo.jpg", "IMAGE/WEBP", "photo.webp")
  @TestData("show.PHP", "image/gif", "show.gif")
  @TestData("sunset.v2", "image/avif", "sunset.v2.avif")
  @TestData("photo.png", "application/octet-stream", "photo.png")
  @TestData("photo", "", "photo")
  @TestData("setup.exe", "binary/octet-stream", "setup")
  @TestData("scan.page", "image/unknown", "scan")
  @TestData("sign-in.html", "text/html", "null")
  @TestData("setup.exe", "application/x-msdownload", "null")
  public givesAPictureAnEndingOfItsTypeAndNoNameToAnotherKindOfFile(file: string, type: string, expected: string): void {
    Assert.areEqual(expected, WebViewDownloadName.ofPicture(file, type)?.text ?? "null");
  }
}
