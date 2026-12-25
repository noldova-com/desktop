/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { WebViewFileRequest } from "../../src/models/web-view-file-request.js";

@TestClass
export class WebViewFileRequestTests {
  @TestMethod
  @TestData("", "")
  @TestData(".TXT, .tar.gz,application/pdf", "txt,gz,pdf")
  @TestData("image/png,.png", "png")
  @TestData("image/png,font/unknown", "")
  @TestData("../secret", "")
  @TestData(".png,".repeat(101), "")
  public offersTheKindsOfFilesThePageNamesOrAllWhenOneIsUnknown(accept: string, expected: string): void {
    Assert.areEqual(expected, new WebViewFileRequest(accept, false, false, "example.com").extensions.join(","));
  }

  @TestMethod
  @TestData("https://example.com:8443", false, "example.com:8443 .txt true false false")
  @TestData("https://example.com", true, "example.com .txt true true false")
  @TestData("made-up", true, "made-up .txt true true false")
  @TestData("null", false, " .txt true false false")
  @TestData("null", true, " .txt true true true")
  public namesTheSiteThatAsksAndKnowsAFolderWithoutOne(origin: string, wantsFolder: boolean, expected: string): void {
    const request = WebViewFileRequest.read(JsonReader.fromValue({ accept: ".txt", multiple: true, wantsFolder, origin }));

    Assert.areEqual(expected, `${request.site} ${request.accept} ${request.isMultiple} ${request.isFolder} ${request.lacksSite}`);
  }

  @TestMethod
  public keepsTheEndOfALongSite(): void {
    const request = WebViewFileRequest.read(JsonReader.fromValue({ accept: "", multiple: false, wantsFolder: true, origin: `https://bank.example.${"a".repeat(50)}.example.com` }));

    Assert.areEqual(`…${"a".repeat(48)}.example.com`, request.site);
  }

  @TestMethod
  @TestData(false, false, true)
  @TestData(true, false, false)
  @TestData(false, true, false)
  public knowsWhetherAFieldStillAsksForTheSame(isMultiple: boolean, isFolder: boolean, expected: boolean): void {
    Assert.areEqual(expected, new WebViewFileRequest("", false, false, "a").asksAs(new WebViewFileRequest(".txt", isMultiple, isFolder, "b")));
  }
}
