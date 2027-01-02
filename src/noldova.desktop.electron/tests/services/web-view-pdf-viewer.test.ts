/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import type { IWebViewFrame } from "../../src/interfaces/i-web-view-frame.js";
import type { IWebViewRequest } from "../../src/interfaces/i-web-view-request.js";
import { WebViewPdfViewer } from "../../src/services/web-view-pdf-viewer.js";
import { CrashedWebViewFrame } from "../fixtures/crashed-web-view-frame.fixture.js";
import { FakeFrameNavigation } from "../fixtures/fake-frame-navigation.fixture.js";
import { FakeWebViewFrame } from "../fixtures/fake-web-view-frame.fixture.js";

@TestClass
export class WebViewPdfViewerTests {
  private static readonly SITE: string = "https://example.com";
  private static readonly VIEWER: string = "chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai";
  private static readonly OTHER: string = "chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
  private static readonly PAGE: string = `${WebViewPdfViewerTests.VIEWER}/index.html`;

  private readonly viewer: WebViewPdfViewer = new WebViewPdfViewer();
  private readonly document: FakeWebViewFrame = new FakeWebViewFrame(4, WebViewPdfViewerTests.SITE);
  private readonly shown: FakeWebViewFrame = new FakeWebViewFrame(9, WebViewPdfViewerTests.VIEWER, this.document);

  @TestMethod
  @TestData("mainFrame", "Content-Type", "application/pdf", true)
  @TestData("subFrame", "content-type", " Application/PDF ; charset=binary", true)
  @TestData("object", "CONTENT-TYPE", "application/pdf", true)
  @TestData("xhr", "Content-Type", "application/pdf", false)
  @TestData("mainFrame", "Content-Type", "application/pdfx", false)
  @TestData("mainFrame", "Content-Type", "application/pdf, text/html", false)
  @TestData("mainFrame", "Content-Type", "application/pdf;a=b, text/html", false)
  @TestData("mainFrame", "Content-Type", "text/html", false)
  @TestData("mainFrame", "X-Content-Type", "application/pdf", false)
  public letsTheViewersPageInOnceBelowAFrameThatGotAPdf(resourceType: string, header: string, type: string, isAllowed: boolean): void {
    this.answer(resourceType, { [header]: [type] });

    Assert.areEqual(`${isAllowed},false`, [this.takesPage(), this.takesPage()].join(","));
  }

  @TestMethod
  public letsInNothingButThatPageInADirectChildAndNeverByARedirect(): void {
    const { VIEWER, OTHER, PAGE } = WebViewPdfViewerTests;
    const child = new FakeWebViewFrame(9, WebViewPdfViewerTests.SITE, this.document);
    const below = new FakeWebViewFrame(10, WebViewPdfViewerTests.SITE, child);
    this.answer("mainFrame", { "Content-Type": ["application/pdf"] });

    const refused = [
      this.takes(`${PAGE}?a`, "subFrame", child),
      this.takes(`${VIEWER}/other.html`, "subFrame", child),
      this.takes(`${OTHER}/index.html`, "subFrame", child),
      this.takes("chrome://resources/index.html", "subFrame", child),
      this.takes(PAGE, "mainFrame", child),
      this.takes(PAGE, "object", child),
      this.takes(PAGE, "xhr", child),
      this.takes(PAGE, "subFrame", below),
      this.takes(PAGE, "subFrame", this.document),
      this.takes(PAGE, "subFrame", null),
      this.takes(PAGE, "subFrame", child, true)
    ];

    Assert.areEqual(new Array(11).fill(false).join(","), refused.join(","));
    Assert.isTrue(this.takesPage());
  }

  @TestMethod
  public takesAPageThatNamesASecondTypeForNoPdf(): void {
    this.answer("mainFrame", { "Content-Type": ["application/pdf", "text/html"] });
    const inOne = this.takesPage();
    this.answer("mainFrame", { "Content-Type": ["application/pdf"], "content-type": ["text/html"] });

    Assert.areEqual("false,false", [inOne, this.takesPage()].join(","));
  }

  @TestMethod
  public letsInTheViewersFilesOnlyForItsOwnFrame(): void {
    const { VIEWER, OTHER, SITE } = WebViewPdfViewerTests;
    const urls = [`${VIEWER}/main.js`, "chrome://resources/js/load_time_data.js", `${OTHER}/main.js`, "chrome://settings/a.js", `${SITE}/a.js`];

    Assert.areEqual("true,true,false,false,false", urls.map(t => this.takes(t, "script", this.shown)).join(","));
    Assert.areEqual("false,false", urls.slice(0, 2).map(t => this.takes(t, "script", this.document)).join(","));
    Assert.isFalse(this.takes(`${VIEWER}/main.js`, "script", null));
    Assert.areEqual("true,true,false,false,false", urls.map(t => WebViewPdfViewer.isOwnRequest(WebViewPdfViewerTests.request(t, "script", null))).join(","));
  }

  @TestMethod
  public letsInTheViewersFilesWhileItsFrameStillHasTheOriginOfThePageBefore(): void {
    const { VIEWER, SITE, PAGE } = WebViewPdfViewerTests;
    const frame = new FakeWebViewFrame(9, SITE, this.document);
    const other = new FakeWebViewFrame(10, SITE, this.document);
    const takesFile = (from: IWebViewFrame, url: string = `${VIEWER}/main.js`): boolean => this.takes(url, "script", from);
    this.answer("mainFrame", { "Content-Type": ["application/pdf"] });

    const before = takesFile(frame);
    this.takesPage();
    this.viewer.noteAdmitted(WebViewPdfViewerTests.request(`${VIEWER}/main.js`, "script", frame));
    const held = takesFile(frame);
    this.viewer.noteAdmitted(WebViewPdfViewerTests.request(PAGE, "subFrame", frame));
    this.viewer.noteResponse({ ...WebViewPdfViewerTests.request(PAGE, "subFrame", frame), responseHeaders: { "Content-Type": ["text/html"] } });
    const opening = [takesFile(frame), takesFile(frame, "chrome://resources/js/load_time_data.js"), takesFile(other), takesFile(this.document), takesFile(frame, `${SITE}/a.js`), this.takes(PAGE, "subFrame", frame)];
    const shown = [takesFile(this.shown), takesFile(frame)];
    this.answer("mainFrame", { "Content-Type": ["application/pdf"] });
    this.takesPage();
    this.viewer.noteAdmitted(WebViewPdfViewerTests.request(PAGE, "subFrame", frame));
    this.answer("subFrame", { "Content-Type": ["text/html"] }, frame);

    Assert.areEqual("false|false|true,true,false,false,false,false|true,false|false", [before, held, opening.join(","), shown.join(","), takesFile(frame)].join("|"));
  }

  @TestMethod
  public keepsOnlyTheLast64FramesWhoseViewerOpens(): void {
    const frames = Array.from({ length: 65 }, (_, index) => new FakeWebViewFrame(index + 20, WebViewPdfViewerTests.SITE, this.document));
    for (const frame of frames) {
      this.answer("mainFrame", { "Content-Type": ["application/pdf"] });
      this.takes(WebViewPdfViewerTests.PAGE, "subFrame", frame);
      this.viewer.noteAdmitted(WebViewPdfViewerTests.request(WebViewPdfViewerTests.PAGE, "subFrame", frame));
    }

    Assert.areEqual("false,true,true", [frames[0], frames[1], frames[64]].map(t => this.takes(`${WebViewPdfViewerTests.VIEWER}/main.js`, "script", t ?? null)).join(","));
  }

  @TestMethod
  public forgetsAPdfOnceItsFrameGetsAnotherDocumentAndKeepsOnlyTheLast64(): void {
    this.answer("mainFrame", { "Content-Type": ["application/pdf"] });
    this.viewer.noteResponse(WebViewPdfViewerTests.request(WebViewPdfViewerTests.SITE, "subFrame", null));
    this.answer("mainFrame");
    const replaced = this.takesPage();
    const frames = Array.from({ length: 65 }, (_, index) => new FakeWebViewFrame(index + 20, WebViewPdfViewerTests.SITE));
    for (const frame of frames)
      this.answer("subFrame", { "Content-Type": ["application/pdf"] }, frame);

    const kept = frames.slice(0, 2).map(t => this.takes(WebViewPdfViewerTests.PAGE, "subFrame", new FakeWebViewFrame(9, WebViewPdfViewerTests.SITE, t)));

    Assert.areEqual("false,false,true", [replaced, ...kept].join(","));
  }

  @TestMethod
  public letsOnlyTheViewerItselfSendItsOwnChildFrameToAnAddressOfTheViewer(): void {
    const { VIEWER, OTHER, SITE } = WebViewPdfViewerTests;
    const content = new FakeWebViewFrame(10, SITE, this.shown);
    const stream = `${VIEWER}/7c0ab6e2`;
    const allows = (url: string, frame: IWebViewFrame | null, initiator: IWebViewFrame | null, isMainFrame: boolean = false): boolean =>
      WebViewPdfViewer.allowsNavigation(new FakeFrameNavigation(url, isMainFrame, frame, initiator));

    Assert.isTrue(allows(stream, content, this.shown));
    Assert.areEqual("false,false,false,false,false,false,false", [
      allows(stream, content, this.shown, true),
      allows(`${OTHER}/7c0ab6e2`, content, this.shown),
      allows(`${SITE}/next`, content, this.shown),
      allows(stream, content, this.document),
      allows(stream, content, null),
      allows(stream, this.shown, this.shown),
      allows(stream, null, this.shown)
    ].join(","));
    Assert.isFalse(allows(stream, this.document, this.shown));
  }

  @TestMethod
  public letsNothingInForAFrameThatCrashed(): void {
    const crashed = new CrashedWebViewFrame();
    const stream = `${WebViewPdfViewerTests.VIEWER}/7c0ab6e2`;
    this.answer("mainFrame", { "Content-Type": ["application/pdf"] });

    Assert.areEqual("false,false,false,false", [
      WebViewPdfViewer.allowsNavigation(new FakeFrameNavigation(stream, false, crashed, this.shown)),
      WebViewPdfViewer.allowsNavigation(new FakeFrameNavigation(stream, false, new FakeWebViewFrame(10, WebViewPdfViewerTests.SITE, this.shown), crashed)),
      this.takes(WebViewPdfViewerTests.PAGE, "subFrame", crashed),
      this.takes(`${WebViewPdfViewerTests.VIEWER}/index.js`, "script", crashed)
    ].join(","));
  }

  private answer(resourceType: string, responseHeaders?: Readonly<Record<string, string[]>>, frame: IWebViewFrame = this.document): void {
    const request = WebViewPdfViewerTests.request(`${WebViewPdfViewerTests.SITE}/a.pdf`, resourceType, frame);
    this.viewer.noteResponse(Object.isUndefined(responseHeaders) ? request : { ...request, responseHeaders });
  }

  private takesPage(): boolean {
    return this.takes(WebViewPdfViewerTests.PAGE, "subFrame", new FakeWebViewFrame(9, WebViewPdfViewerTests.SITE, this.document));
  }

  private takes(url: string, resourceType: string, frame: IWebViewFrame | null, isRedirect: boolean = false): boolean {
    return this.viewer.takesRequest(WebViewPdfViewerTests.request(url, resourceType, frame), isRedirect);
  }

  private static request(url: string, resourceType: string, frame: IWebViewFrame | null): IWebViewRequest {
    return { id: 1, url, resourceType, frame };
  }
}
