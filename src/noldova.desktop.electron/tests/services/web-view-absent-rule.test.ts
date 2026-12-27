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

import { WebViewAbsentRule } from "../../src/services/web-view-absent-rule.js";
import { WebViewContentsRules } from "../../src/services/web-view-contents-rules.js";
import { WebViewPrintGuard } from "../../src/services/web-view-print-guard.js";
import { WebViewPrivacyGuard } from "../../src/services/web-view-privacy-guard.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";

@TestClass
export class WebViewAbsentRuleTests {
  private static readonly ADD: string = "Page.addScriptToEvaluateOnNewDocument";

  private readonly guest: FakeWebViewContents = new FakeWebViewContents(5);

  @TestMethod
  @TestData("frame-1", "frame-1 Page.addScriptToEvaluateOnNewDocument")
  @TestData(undefined, "")
  public async leavesItOutOfEveryPageOrFrameBeforeItsOwnCode(session: string | undefined, framed: string): Promise<void> {
    await WebViewAbsentRule.removeAsync(this.guest, session);

    const [sent] = this.guest.debugger.sent;
    const page = createContext({ WebTransport: Object, ServiceWorker: Object, ServiceWorkerContainer: Object, ServiceWorkerRegistration: Object });
    runInContext("class Navigator { get serviceWorker() { return {}; } get language() { return 'en'; } } globalThis.Navigator = Navigator; globalThis.navigator = new Navigator();", page);
    runInContext(String(Reflect.get(sent?.params ?? {}, "source")), page);
    Assert.areEqual(WebViewAbsentRuleTests.ADD, this.guest.debugger.methods().join(","));
    Assert.areEqual(framed, this.guest.debugger.framed.join(","));
    Assert.isTrue(Reflect.get(sent?.params ?? {}, "runImmediately"));
    Assert.areEqual("", runInContext("['WebTransport', 'ServiceWorker', 'ServiceWorkerContainer', 'ServiceWorkerRegistration'].filter(t => t in globalThis).join()", page));
    Assert.areEqual("false undefined en", runInContext("`${'serviceWorker' in navigator} ${typeof navigator.serviceWorker} ${navigator.language}`", page));
  }

  @TestMethod
  @TestData("class ServiceWorkerRegistration { get backgroundFetch() { return {}; } showNotification() {} } globalThis.held = new ServiceWorkerRegistration(); globalThis.ServiceWorkerRegistration = ServiceWorkerRegistration;", "false true")
  @TestData("globalThis.held = {};", "false false")
  public async leavesDownloadsInTheBackgroundOutOfARegistrationButNotItsNotifications(setup: string, expected: string): Promise<void> {
    await WebViewAbsentRule.removeAsync(this.guest);

    const page = createContext({ BackgroundFetchManager: Object });
    runInContext(`globalThis.Navigator = class {}; ${setup}`, page);
    runInContext(String(Reflect.get(this.guest.debugger.sent[0]?.params ?? {}, "source")), page);
    Assert.areEqual(expected, runInContext("`${'backgroundFetch' in held} ${'showNotification' in held}`", page));
    Assert.isFalse(runInContext("'BackgroundFetchManager' in globalThis", page));
  }

  @TestMethod
  public async leavesItUndefinedInAWorkerAlsoWhenTheEngineAddsItLater(): Promise<void> {
    await WebViewAbsentRule.removeFromWorkerAsync(this.guest, "worker-1");

    const worker = createContext({});
    runInContext(String(Reflect.get(this.guest.debugger.sent[0]?.params ?? {}, "expression")), worker);
    runInContext("Reflect.defineProperty(globalThis, 'WebTransport', { value: Object })", worker);
    Assert.areEqual("worker-1 Runtime.evaluate", this.guest.debugger.framed.join(","));
    Assert.areEqual("undefined", runInContext("typeof WebTransport", worker));
  }

  @TestMethod
  public async leavesDownloadsInTheBackgroundOutOfTheRegistrationInsideAServiceWorker(): Promise<void> {
    await WebViewAbsentRule.removeFromWorkerAsync(this.guest, "worker-1");

    const worker = createContext({ BackgroundFetchManager: Object });
    runInContext("globalThis.ServiceWorkerRegistration = class { get backgroundFetch() { return {}; } showNotification() {} }; globalThis.registration = new ServiceWorkerRegistration();", worker);
    runInContext(String(Reflect.get(this.guest.debugger.sent[0]?.params ?? {}, "expression")), worker);
    Assert.areEqual("false true false", runInContext("`${'backgroundFetch' in registration} ${'showNotification' in registration} ${'BackgroundFetchManager' in globalThis}`", worker));
  }

  @TestMethod
  public async startsNoPageWhenTheEngineRefusesTheScript(): Promise<void> {
    const waitAsync = (): Promise<void> => new Promise(() => undefined);
    this.guest.debugger.replies.set(WebViewAbsentRuleTests.ADD, params => String(Reflect.get(params, "source")).includes("WebTransport")
      ? Promise.reject(new Error("refused")) : Promise.resolve({ identifier: "1" }));

    const starting = WebViewContentsRules.startAsync(this.guest, new WebViewPrintGuard("1", "key-1", waitAsync, () => undefined),
      new WebViewPrivacyGuard("1", () => null, waitAsync, () => undefined), () => undefined);

    Assert.areEqual("Error: refused", await starting.then(() => String.empty, (error: unknown) => String(error)));
  }
}
