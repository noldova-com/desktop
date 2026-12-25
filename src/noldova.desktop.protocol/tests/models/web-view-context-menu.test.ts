/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { JsonException, type JsonObject } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WebViewContextMenu, WebViewMenuAction, WebViewMenuMedia } from "@noldova/desktop.protocol";

@TestClass
export class WebViewContextMenuTests {
  private static readonly PAGE: string = "https://example.com/";
  private static readonly PLAIN: JsonObject = {
    number: 1, x: 4, y: 5, isKeyboard: false, page: WebViewContextMenuTests.PAGE, linkText: "", selection: "", isEditable: false, suggestions: [], actions: []
  };

  @TestMethod
  public pinsItsWireForm(): void {
    const plain = new WebViewContextMenu(1, 4, 5, false, WebViewContextMenuTests.PAGE, null, null, String.empty, null, null, String.empty, false, null, [], []);
    const full = new WebViewContextMenu(7, 4, 5, true, WebViewContextMenuTests.PAGE, "https://example.com/frame", "https://example.com/next", "Next",
      WebViewMenuMedia.Image, "https://example.com/a.png", "wrold", true, "wrold", ["world"], [WebViewMenuAction.Copy, WebViewMenuAction.ReplaceMisspelling]);

    Assert.areEqual(JSON.stringify(WebViewContextMenuTests.PLAIN), JSON.stringify(plain.toJson()));
    Assert.areEqual("{\"number\":7,\"x\":4,\"y\":5,\"isKeyboard\":true,\"page\":\"https://example.com/\",\"frame\":\"https://example.com/frame\","
      + "\"link\":\"https://example.com/next\","
      + "\"linkText\":\"Next\",\"media\":\"Image\",\"mediaAddress\":\"https://example.com/a.png\",\"selection\":\"wrold\",\"isEditable\":true,"
      + "\"word\":\"wrold\","
      + "\"suggestions\":[\"world\"],\"actions\":[\"Copy\",\"ReplaceMisspelling\"]}", JSON.stringify(full.toJson()));
    Assert.areEqual(JSON.stringify(full.toJson()), JSON.stringify(WebViewContextMenu.fromJson(full.toJson()).toJson()));
    Assert.areEqual(JSON.stringify(plain.toJson()), JSON.stringify(WebViewContextMenu.fromJson(plain.toJson()).toJson()));
  }

  @TestMethod
  public refusesAnInvalidMenu(): void {
    const create = (x: number, y: number, media: WebViewMenuMedia | null, mediaAddress: string | null, word: string | null, suggestions: readonly string[],
      actions: readonly WebViewMenuAction[], number: number = 1): WebViewContextMenu => new WebViewContextMenu(number, x, y, false, WebViewContextMenuTests.PAGE, null, null, String.empty,
      media, mediaAddress, String.empty, true, word, suggestions, actions);

    Assert.areEqual("number", Assert.throws(() => create(0, 0, null, null, null, [], [], 0), ArgumentException).parameterName);
    Assert.areEqual("number", Assert.throws(() => create(0, 0, null, null, null, [], [], 1.5), ArgumentException).parameterName);
    Assert.areEqual("x", Assert.throws(() => create(0.5, 0, null, null, null, [], []), ArgumentException).parameterName);
    Assert.areEqual("y", Assert.throws(() => create(0, Number.NaN, null, null, null, [], []), ArgumentException).parameterName);
    Assert.areEqual("mediaAddress", Assert.throws(() => create(0, 0, null, "https://example.com/a.png", null, [], []), ArgumentException).parameterName);
    Assert.areEqual("word", Assert.throws(() => create(0, 0, null, null, String.empty, [], []), ArgumentException).parameterName);
    Assert.areEqual("word", Assert.throws(() => create(0, 0, null, null, null, ["world"], []), ArgumentException).parameterName);
    const repeated = [WebViewMenuAction.Copy, WebViewMenuAction.Copy];
    Assert.areEqual("actions", Assert.throws(() => create(0, 0, null, null, null, [], repeated), ArgumentException).parameterName);
  }

  @TestMethod
  public namesTheInvalidField(): void {
    const plain = WebViewContextMenuTests.PLAIN;

    Assert.areEqual("$.media", Assert.throws(() => WebViewContextMenu.fromJson({ ...plain, media: "Film" }), JsonException).path);
    Assert.areEqual("$.actions", Assert.throws(() => WebViewContextMenu.fromJson({ ...plain, actions: ["Print"] }), JsonException).path);
    Assert.areEqual("$.actions", Assert.throws(() => WebViewContextMenu.fromJson({ ...plain, actions: ["Copy", "Copy"] }), JsonException).path);
    Assert.areEqual("$.extra", Assert.throws(() => WebViewContextMenu.fromJson({ ...plain, extra: 1 }), JsonException).path);
  }
}
