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
import { WebViewServiceWorkerScripts } from "../../src/services/web-view-service-worker-scripts.js";

@TestClass
export class WebViewServiceWorkerScriptsTests {
  private static readonly POLICY: string = "connect-src http: https: data: blob:";
  private static readonly REQUEST: IWebViewRequest = { id: 1, url: "https://example.com/worker.js", resourceType: "script" };

  private readonly scripts: WebViewServiceWorkerScripts = new WebViewServiceWorkerScripts();

  @TestMethod
  @TestData("Service-Worker", "script", true)
  @TestData("service-worker", "script", true)
  @TestData("Service-Worker", "other", false)
  @TestData("Accept", "script", false)
  public knowsAServiceWorkersScriptByItsHeader(name: string, value: string, isScript: boolean): void {
    Assert.areEqual(isScript, this.scripts.note({ ...WebViewServiceWorkerScriptsTests.REQUEST, requestHeaders: { [name]: value } }));
  }

  @TestMethod
  public addsItsPolicyToTheAnswerOfAScriptItNotedUntilTheRequestEnds(): void {
    const { POLICY, REQUEST } = WebViewServiceWorkerScriptsTests;
    const received = { ...REQUEST, responseHeaders: { Server: ["a"] } };
    const guard = (request: IWebViewRequest): string => JSON.stringify(this.scripts.guard(request, { cancel: false }));

    const isScript = this.scripts.note(REQUEST);
    const before = guard(received);
    this.scripts.note({ ...REQUEST, requestHeaders: { "Service-Worker": "script" } });
    const noted = guard(received);
    const bare = guard(REQUEST);
    const other = guard({ ...received, id: 2 });
    const changed = this.scripts.guard(received, { cancel: false, responseHeaders: { Server: ["b"] } });
    const refused = this.scripts.guard(received, { cancel: true });
    this.scripts.endRequest(1);
    const ended = guard(received);

    Assert.isFalse(isScript);
    Assert.areEqual(JSON.stringify({ cancel: false }), before);
    Assert.areEqual(JSON.stringify({ cancel: false, responseHeaders: { Server: ["a"], "content-security-policy": [POLICY] } }), noted);
    Assert.areEqual(JSON.stringify({ cancel: false, responseHeaders: { "content-security-policy": [POLICY] } }), bare);
    Assert.areEqual(before, other);
    Assert.areEqual(JSON.stringify({ cancel: false, responseHeaders: { Server: ["b"], "content-security-policy": [POLICY] } }), JSON.stringify(changed));
    Assert.areEqual(JSON.stringify({ cancel: true }), JSON.stringify(refused));
    Assert.areEqual(before, ended);
  }
}
