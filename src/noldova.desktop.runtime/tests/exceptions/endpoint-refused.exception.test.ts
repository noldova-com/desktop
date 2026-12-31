/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { ConnectionException, EndpointRefusedException } from "@noldova/desktop.runtime";

@TestClass
export class EndpointRefusedExceptionTests {
  @TestMethod
  public keepsTheAddressAndIsNoConnectionThatMayBeTriedAgain(): void {
    const exception = new EndpointRefusedException("tcp://127.0.0.1:4100");

    Assert.areEqual("The runtime's address \"tcp://127.0.0.1:4100\" is not the socket in this data directory, so nothing was connected to.", exception.message);
    Assert.areEqual("tcp://127.0.0.1:4100", exception.endpoint);
    Assert.isFalse(exception instanceof ConnectionException);
    Assert.areEqual("EndpointRefusedException", exception.name);
  }
}
