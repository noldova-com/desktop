/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WebViewCertificateProblem } from "@noldova/desktop.protocol";

@TestClass
export class WebViewCertificateProblemTests {
  @TestMethod
  public namesEveryMemberByItsName(): void {
    Assert.areEqual("Untrusted,Expired,WrongName,Other", Object.values(WebViewCertificateProblem).join(","));
  }
}
