/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createContext, runInContext } from "node:vm";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { WebViewContentsRules } from "../../src/services/web-view-contents-rules.js";
import { WebViewPrintGuard } from "../../src/services/web-view-print-guard.js";
import { WebViewPrivacyGuard } from "../../src/services/web-view-privacy-guard.js";
import { WebViewTransportRule } from "../../src/services/web-view-transport-rule.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";

@TestClass
export class WebViewTransportRuleTests {
  private static readonly ADD: string = "Page.addScriptToEvaluateOnNewDocument";

  private readonly guest: FakeWebViewContents = new FakeWebViewContents(5);

  @TestMethod
  @TestData("frame-1", "frame-1 Page.addScriptToEvaluateOnNewDocument")
  @TestData(undefined, "")
  public async leavesItOutOfEveryPageOrFrameBeforeItsOwnCode(session: string | undefined, framed: string): Promise<void> {
    await WebViewTransportRule.removeAsync(this.guest, session);

    const [sent] = this.guest.debugger.sent;
    const page = createContext({ WebTransport: Object });
    runInContext(String(Reflect.get(sent?.params ?? {}, "source")), page);
    Assert.areEqual(WebViewTransportRuleTests.ADD, this.guest.debugger.methods().join(","));
    Assert.areEqual(framed, this.guest.debugger.framed.join(","));
    Assert.isTrue(Reflect.get(sent?.params ?? {}, "runImmediately"));
    Assert.areEqual("false undefined", runInContext("`${'WebTransport' in globalThis} ${typeof WebTransport}`", page));
  }

  @TestMethod
  public async leavesItUndefinedInAWorkerAlsoWhenTheEngineAddsItLater(): Promise<void> {
    await WebViewTransportRule.removeFromWorkerAsync(this.guest, "worker-1");

    const worker = createContext({});
    runInContext(String(Reflect.get(this.guest.debugger.sent[0]?.params ?? {}, "expression")), worker);
    runInContext("Reflect.defineProperty(globalThis, 'WebTransport', { value: Object })", worker);
    Assert.areEqual("worker-1 Runtime.evaluate", this.guest.debugger.framed.join(","));
    Assert.areEqual("undefined", runInContext("typeof WebTransport", worker));
  }

  @TestMethod
  public async startsNoPageWhenTheEngineRefusesTheScript(): Promise<void> {
    const waitAsync = (): Promise<void> => new Promise(() => undefined);
    this.guest.debugger.replies.set(WebViewTransportRuleTests.ADD, params => String(Reflect.get(params, "source")).includes("WebTransport")
      ? Promise.reject(new Error("refused")) : Promise.resolve({ identifier: "1" }));

    const starting = WebViewContentsRules.startAsync(this.guest, new WebViewPrintGuard("1", "key-1", waitAsync, () => undefined),
      new WebViewPrivacyGuard("1", () => null, waitAsync, () => undefined), () => undefined);

    Assert.areEqual("Error: refused", await starting.then(() => String.empty, (error: unknown) => String(error)));
  }
}
