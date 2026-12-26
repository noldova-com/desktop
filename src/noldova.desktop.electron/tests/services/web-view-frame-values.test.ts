/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { WebViewFrameValues } from "../../src/services/web-view-frame-values.js";

@TestClass
export class WebViewFrameValuesTests {
  private static readonly DISPOSED: string = "Render frame was disposed before WebFrameMain could be accessed";

  @TestMethod
  public readsTheFramesThatCanStillBeRead(): void {
    const values = WebViewFrameValues.read(() => [1, 2, 3], frame => frame === 2 ? WebViewFrameValuesTests.fail() : frame * 10);

    Assert.areEqual("10,30", values.join(","));
  }

  @TestMethod
  public readsNoneOfAPageThatCrashed(): void {
    const values = WebViewFrameValues.read(() => WebViewFrameValuesTests.fail(), () => 1);

    Assert.areEqual(0, values.length);
  }

  @TestMethod
  public readsOneValueAndNothingFromAFrameThatIsMissingOrCrashed(): void {
    const values = [() => "read", () => undefined, () => WebViewFrameValuesTests.fail()].map(t => WebViewFrameValues.readOne(t));

    Assert.areEqual("read,null,null", values.map(String).join(","));
  }

  private static fail(): never {
    throw new Error(WebViewFrameValuesTests.DISPOSED);
  }
}
