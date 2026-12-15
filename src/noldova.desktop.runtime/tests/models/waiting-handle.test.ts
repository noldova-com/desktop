/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WaitingHandle } from "@noldova/desktop.runtime";

@TestClass
export class WaitingHandleTests {
  @TestMethod
  public handsItselfToItsCallbackOnlyOnceDisposed(): void {
    const finished: WaitingHandle[] = [];
    const handle = new WaitingHandle(t => finished.push(t));
    const before = finished.length;

    handle[Symbol.dispose]();

    Assert.areEqual(0, before);
    Assert.areEqual(1, finished.length);
    Assert.areEqual(handle, finished[0]);
  }
}
