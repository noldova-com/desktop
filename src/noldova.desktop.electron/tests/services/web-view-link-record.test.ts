/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { Resources } from "../../src/resources.js";
import { FakeLinkPage } from "../fixtures/fake-link-page.fixture.js";

@TestClass
export class WebViewLinkRecordTests {
  private static readonly MAIL: string = "mailto:ada@example.com";
  private static readonly WAYS: ReadonlyMap<string, (page: FakeLinkPage, note: (press: number) => void) => void> = new Map([
    ["the number before the click", (page, note) => {
      page.down();
      note(7);
      page.click(WebViewLinkRecordTests.MAIL);
    }],
    ["the number after the click", (page, note) => {
      page.down();
      page.click(WebViewLinkRecordTests.MAIL);
      note(7);
    }],
    ["a key", (page, note) => {
      page.key("Enter");
      page.click(WebViewLinkRecordTests.MAIL, 0);
      note(7);
    }],
    ["a held key", (page, note) => {
      page.key("Enter");
      note(7);
      page.key("Enter", true);
      page.click(WebViewLinkRecordTests.MAIL, 0);
    }],
    ["a frame's press after it", (page, note) => {
      page.down();
      note(6);
      page.click(WebViewLinkRecordTests.MAIL);
      note(7);
    }],
    ["a frame's press between it and its click", (page, note) => {
      page.down();
      note(6);
      note(7);
      page.click(WebViewLinkRecordTests.MAIL);
    }],
    ["a held key without a number of its own", (page, note) => {
      page.key("Enter", true);
      page.click(WebViewLinkRecordTests.MAIL, 0);
      note(7);
    }],
    ["a press without a number", page => {
      page.down();
      page.click(WebViewLinkRecordTests.MAIL);
    }],
    ["a number after the record was forgotten", (page, note) => {
      page.down();
      page.run(Resources.forgetLinkScript);
      page.click(WebViewLinkRecordTests.MAIL);
      note(7);
    }],
    ["an agent's key", (page, note) => {
      page.run(Resources.expectKeysScript);
      page.key("Enter");
      page.click(WebViewLinkRecordTests.MAIL, 0);
      note(7);
    }],
    ["a press of another place after it", (page, note) => {
      page.down();
      note(6);
      page.click(WebViewLinkRecordTests.MAIL);
      page.down();
      note(7);
      page.click();
    }],
    ["the number before the press", (page, note) => {
      const pressed = page.time;
      page.time += 2;
      note(7);
      page.down(pressed);
      page.click(WebViewLinkRecordTests.MAIL);
    }],
    ["the numbers of two presses before both", (page, note) => {
      const pressed = page.time;
      page.time += 2;
      note(6);
      note(7);
      page.down(pressed);
      page.down(pressed + 1);
      page.click(WebViewLinkRecordTests.MAIL);
    }],
    ["the number of the press before it, late", (page, note) => {
      const pressed = page.time;
      page.time += 2;
      note(7);
      note(8);
      page.down(pressed);
      page.down(pressed + 1);
      page.click(WebViewLinkRecordTests.MAIL);
    }],
    ["a frame's press before it", (page, note) => {
      note(7);
      page.time += 2;
      page.down();
      page.click(WebViewLinkRecordTests.MAIL);
    }],
    ["a frame's press before it and its own number", (page, note) => {
      note(6);
      page.time += 2;
      page.down();
      note(7);
      page.click(WebViewLinkRecordTests.MAIL);
    }],
    ["a frame's late number and its own before the press", (page, note) => {
      const pressed = page.time;
      page.time += 2;
      note(6);
      note(7);
      page.down(pressed);
      page.click(WebViewLinkRecordTests.MAIL);
    }],
    ["a frame's late number and its own at the time of the press", (page, note) => {
      note(6);
      note(7);
      page.down();
      page.click(WebViewLinkRecordTests.MAIL);
    }],
    ["an early number that was forgotten", (page, note) => {
      const pressed = page.time;
      page.time += 2;
      note(7);
      page.run(Resources.forgetLinkScript);
      page.down(pressed);
      page.click(WebViewLinkRecordTests.MAIL);
    }],
    ["another link", (page, note) => {
      page.down();
      note(7);
      page.click("mailto:other@example.com");
    }],
    ["a click too long ago", (page, note) => {
      page.down();
      note(7);
      page.click(WebViewLinkRecordTests.MAIL);
      page.time += 5001;
    }]
  ]);

  @TestMethod
  @TestData("the number before the click", true)
  @TestData("the number after the click", true)
  @TestData("a key", true)
  @TestData("a held key", true)
  @TestData("the number before the press", true)
  @TestData("the numbers of two presses before both", true)
  @TestData("the number of the press before it, late", false)
  @TestData("a frame's press before it", false)
  @TestData("a frame's press before it and its own number", true)
  @TestData("a frame's late number and its own before the press", false)
  @TestData("a frame's late number and its own at the time of the press", false)
  @TestData("an early number that was forgotten", false)
  @TestData("a frame's press after it", false)
  @TestData("a frame's press between it and its click", false)
  @TestData("a held key without a number of its own", false)
  @TestData("a press without a number", false)
  @TestData("a number after the record was forgotten", false)
  @TestData("an agent's key", null)
  @TestData("a press of another place after it", null)
  @TestData("another link", null)
  @TestData("a click too long ago", null)
  public tiesAPressedLinkToThePressTheHostCounted(way: string, isSame: boolean | null): void {
    const page = new FakeLinkPage();
    const take = (): unknown => page.run(Resources.formatTakePressedLinkScript(WebViewLinkRecordTests.MAIL, 7));

    WebViewLinkRecordTests.WAYS.get(way)?.(page, t => page.run(Resources.formatNotePressScript(t)));

    Assert.areEqual(isSame, take());
    Assert.isNull(take());
  }
}
