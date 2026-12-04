/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { NpmStall } from "../../../src/models/processes/npm-stall.js";

@TestClass
export class NpmStallTests {
  @TestMethod
  @TestData("12 error code EIDLETIMEOUT", true)
  @TestData("12 error code EIDLETIMEOUT\r", true)
  @TestData("12 error code ETIMEDOUT\n13 error syscall read", true)
  @TestData("12 error code ECONNRESET\n13 error network aborted", true)
  @TestData("12 error code ETIMEDOUT\n13 error syscall connect", false)
  @TestData("12 error code ECONNRESET", false)
  @TestData("13 error syscall read", false)
  @TestData("12 error code ENOTFOUND" + "\n" + "13 error syscall getaddrinfo", true)
  @TestData("12 error code ENOTFOUND" + "\r\n" + "13 error syscall getaddrinfo\r", true)
  @TestData("12 error code ENOTFOUND" + "\n" + "13 error syscall connect", false)
  @TestData("13 error syscall getaddrinfo", false)
  @TestData("12 error code E404", false)
  @TestData("", false)
  public tellsANetworkFailureNpmDoesNotRetryFromAnyOtherFailure(log: string, isRetriable: boolean): void {
    Assert.areEqual(isRetriable, NpmStall.isRetriable(log));
  }
}
