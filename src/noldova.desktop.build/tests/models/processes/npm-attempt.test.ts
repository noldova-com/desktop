/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { NpmAttempt } from "../../../src/models/processes/npm-attempt.js";
import { ProcessResult } from "../../../src/models/processes/process-result.js";

@TestClass
export class NpmAttemptTests {
  @TestMethod
  @TestData(1, "12 error code EIDLETIMEOUT", true)
  @TestData(0, "12 error code EIDLETIMEOUT", false)
  @TestData(1, "12 error code E404", false)
  public triesAgainOnlyAFailureOfTheNetwork(exitCode: number, log: string, isRetriable: boolean): void {
    Assert.areEqual(isRetriable, new NpmAttempt(new ProcessResult(exitCode, "", ""), "/logs", log).isRetriable);
  }
}
