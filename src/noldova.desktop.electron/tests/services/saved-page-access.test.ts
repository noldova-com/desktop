/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import type { IWebViewRequest } from "../../src/interfaces/i-web-view-request.js";
import { Resources } from "../../src/resources.js";
import { SavedPageAccess } from "../../src/services/saved-page-access.js";
import { FakeWebViewFrame } from "../fixtures/fake-web-view-frame.fixture.js";

@TestClass
export class SavedPageAccessTests {
  private static page(access: SavedPageAccess): IWebViewRequest {
    return { id: 1, webContentsId: 7, url: access.address, resourceType: "mainFrame", method: "GET" };
  }

  private static image(access: SavedPageAccess): IWebViewRequest {
    const frame = Object.assign(new FakeWebViewFrame(1), { url: access.address });
    return { ...SavedPageAccessTests.page(access), id: 2, url: new URL("a_files/p.png", access.address).href, resourceType: "image", frame };
  }

  private static start(): SavedPageAccess {
    const access = new SavedPageAccess(7, "a.html");
    access.noteStart({ url: access.address, isMainFrame: true, isSameDocument: false });
    return access;
  }

  private static admit(access: SavedPageAccess, request: IWebViewRequest): Request {
    Assert.isTrue(access.admit(request));
    const ticket = access.issue(request);
    Assert.isFalse(Object.isNull(ticket));
    return new Request(request.url, { headers: { [Resources.savedPageTicket]: ticket ?? String.empty } });
  }

  private static open(): SavedPageAccess {
    const access = SavedPageAccessTests.start();
    const page = SavedPageAccessTests.page(access);
    const request = SavedPageAccessTests.admit(access, page);
    Assert.isFalse(access.admit(SavedPageAccessTests.image(access)));
    Assert.areEqual(page.id, access.take(request)?.id);
    Assert.isNull(access.take(request));
    return access;
  }

  @TestMethod
  public requiresAnExpectedNavigationAndTheSameRequestThroughTheLastStep(): void {
    const early = new SavedPageAccess(7, "a.html");
    Assert.isFalse(early.admit(SavedPageAccessTests.page(early)));
    const wrong = SavedPageAccessTests.start();
    Assert.isFalse(wrong.admit({ ...SavedPageAccessTests.page(wrong), url: early.address }));
    const access = SavedPageAccessTests.start();
    const page = SavedPageAccessTests.page(access);
    const request = SavedPageAccessTests.admit(access, page);
    Assert.isNull(access.take(new Request(request, { method: "POST" })));
    Assert.isFalse(access.admit(SavedPageAccessTests.image(access)));
  }

  @TestMethod
  public bindsTheTicketToTheRequestThatLoadsTheFreshAddress(): void {
    const previous = SavedPageAccessTests.page(SavedPageAccessTests.open());
    for (const id of [1, 2]) {
      const access = new SavedPageAccess(7, "a.html");
      access.expectHistory(previous.url);
      Assert.isFalse(access.redirects(previous));
      access.noteStart({ url: previous.url, isMainFrame: true, isSameDocument: false });
      Assert.isTrue(access.redirects(previous));
      Assert.isFalse(access.redirects(previous));
      const current = { ...SavedPageAccessTests.page(access), id };
      Assert.isTrue(access.admit(current));
      Assert.isNull(access.issue(previous));
      Assert.isNull(access.issue({ ...current, id: 3 }));
      const ticket = access.issue(current);
      const request = new Request(current.url, { headers: { [Resources.savedPageTicket]: ticket ?? String.empty } });
      Assert.areEqual(id, access.take(request)?.id);
      Assert.isNull(access.take(request));
      Assert.isFalse(access.admit(SavedPageAccessTests.page(access)));
    }
  }

  @TestMethod
  public givesEachOpeningItsOwnAddressAndEachRequestOneUse(): void {
    const access = SavedPageAccessTests.open();
    const image = SavedPageAccessTests.image(access);
    Assert.isFalse(access.address === SavedPageAccessTests.open().address);
    Assert.isNull(access.take(new Request(image.url)));
    Assert.isNull(access.issue(image));
    const request = SavedPageAccessTests.admit(access, image);
    Assert.isNull(access.issue(image));
    Assert.isNull(access.take(new Request(image.url, { headers: { [Resources.savedPageTicket]: "2:wrong" } })));
    Assert.areEqual(2, access.take(request)?.id);
    Assert.isNull(access.take(request));
    const other = SavedPageAccessTests.admit(access, { ...image, id: 3 });
    Assert.isNull(access.take(new Request(access.address, { headers: other.headers })));
    Assert.isNull(access.take(other));
    const ended = SavedPageAccessTests.admit(access, { ...image, id: 4 });
    access.finish(4);
    Assert.isNull(access.take(ended));
  }

  @TestMethod
  public admitsOnlyTheMainFramesOwnPicturesAndStyles(): void {
    const access = SavedPageAccessTests.open();
    const image = SavedPageAccessTests.image(access);
    const child = Object.assign(new FakeWebViewFrame(2, "null", new FakeWebViewFrame(1)), { url: access.address });
    for (const request of [{ ...image, frame: child }, { ...image, frame: null }, { ...image, frame: new FakeWebViewFrame(1) }, { ...image, webContentsId: 8 }, { ...image, method: "POST" },
      { ...image, url: SavedPageAccessTests.image(SavedPageAccessTests.open()).url }, { ...image, frame: Object.assign(new FakeWebViewFrame(1), { url: "about:blank" }) }])
      Assert.isFalse(access.admit(request));
    for (const resourceType of ["script", "font", "xhr", "object", "subFrame", "other"])
      Assert.isFalse(access.admit({ ...image, resourceType }));
    access.noteStart({ isMainFrame: false, isSameDocument: false, url: "about:blank" });
    access.noteStart({ isMainFrame: true, isSameDocument: true, url: access.address });
    Assert.isTrue(access.admit({ ...image, resourceType: "stylesheet" }));
  }

  @TestMethod
  @TestData("script")
  @TestData("xhr")
  public refusesActiveRequestsForAnotherLocalFile(resourceType: string): void {
    const access = SavedPageAccessTests.open();
    const request = { ...SavedPageAccessTests.image(access), resourceType, url: new URL("other.html", access.address).href };
    Assert.isFalse(access.admit(request));
    Assert.isNull(access.issue(request));
  }

  @TestMethod
  @TestData("subFrame", false)
  @TestData("image", false)
  @TestData("stylesheet", false)
  @TestData("mainFrame", false)
  @TestData("mainFrame", true)
  public refusesAWebPagesRequestsForLocalContentIncludingLinksAndRedirects(resourceType: string, redirected: boolean): void {
    const access = SavedPageAccessTests.open();
    const frame = Object.assign(new FakeWebViewFrame(1), { url: "https://example.test/" });
    const image = SavedPageAccessTests.image(access);
    const url = resourceType === "image" ? image.url : resourceType === "stylesheet" ? new URL("a_files/style.css", access.address).href : access.address;
    const request = { ...image, frame, resourceType, url };
    if (redirected)
      access.noteStart({ isMainFrame: true, isSameDocument: false, url: "https://example.test/redirect" });
    Assert.isFalse(access.redirects(request));
    Assert.isFalse(access.admit(request));
    Assert.isNull(access.issue(request));
  }

  @TestMethod
  public endsPendingAndFutureReadsEvenWhenTheFrameStillShowsTheOldAddress(): void {
    for (const url of ["about:blank", "https://example.test/", "reload"]) {
      for (const starts of [true, false]) {
        const access = SavedPageAccessTests.open();
        const image = SavedPageAccessTests.image(access);
        const pending = SavedPageAccessTests.admit(access, image);
        const destination = url === "reload" ? access.address : url;
        if (starts)
          access.noteStart({ isMainFrame: true, isSameDocument: false, url: destination });
        else
          Assert.isFalse(access.admit({ ...SavedPageAccessTests.page(access), url: destination }));
        Assert.isNull(access.take(pending));
        Assert.isFalse(access.admit(image));
      }
    }
  }
}
