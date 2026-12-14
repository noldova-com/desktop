/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { WebViewGuestWait } from "../../src/services/web-view-guest-wait.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";

@TestClass
export class WebViewGuestWaitTests {
  @TestMethod
  public async endsForItsOwnPageForAnyPageOrForANewerWaitButNotForAnotherPage(): Promise<void> {
    const wait = new WebViewGuestWait();
    const [first, second] = [new FakeWebViewContents(1), new FakeWebViewContents(2)];
    const ended: string[] = [];
    const note = (name: string, waiting: Promise<void>): Promise<void> => waiting.then(() => {
      ended.push(name);
    });

    wait.end(null);
    const own = note("own", wait.startAsync(first));
    wait.end(second);
    await Promise.resolve();
    const before = ended.length;
    wait.end(first);
    await own;
    const replaced = note("replaced", wait.startAsync(first));
    const any = note("any", wait.startAsync(second));
    await replaced;
    wait.end(null);
    await any;

    Assert.areEqual(0, before);
    Assert.areEqual("own,replaced,any", ended.join(","));
  }
}
