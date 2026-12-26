/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { WebViewPoint } from "../../src/models/web-view-point.js";

@TestClass
export class WebViewPointTests {
  @TestMethod
  public readsAWindowsCornerAndNoneOfAWindowThatWent(): void {
    const corner = WebViewPoint.cornerOf({ x: 10, y: 20, width: 300, height: 200 });

    Assert.areEqual("10,20", `${corner?.x},${corner?.y}`);
    Assert.isTrue(Object.isUndefined(WebViewPoint.cornerOf(undefined)));
  }
}
