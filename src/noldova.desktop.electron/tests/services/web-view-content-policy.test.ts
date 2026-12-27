/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { WebViewContentPolicy } from "../../src/services/web-view-content-policy.js";

@TestClass
export class WebViewContentPolicyTests {
  @TestMethod
  @TestData("X-Other", "{\"X-Other\":[\"script-src 'self'\"],\"content-security-policy\":[\"connect-src https:\"]}")
  @TestData("Content-Security-Policy", "{\"Content-Security-Policy\":[\"script-src 'self'\",\"connect-src https:\"]}")
  public addsAPolicyBesideTheSitesOwn(name: string, expected: string): void {
    const headers = { [name]: ["script-src 'self'"] };

    const changed = WebViewContentPolicy.add(headers, "connect-src https:");

    Assert.areEqual(expected, JSON.stringify(changed));
    Assert.areEqual(1, headers[name]?.length ?? 0);
  }
}
