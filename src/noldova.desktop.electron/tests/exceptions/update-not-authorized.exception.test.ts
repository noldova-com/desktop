/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { ExceptionOptions } from "@noldova/context.exceptions";
import { UpdateHandoffException, UpdateNotAuthorizedException } from "@noldova/desktop.electron";

@TestClass
export class UpdateNotAuthorizedExceptionTests {
  @TestMethod
  public formatsItsMessageAndKeepsItsCause(): void {
    const cause = new Error("The operation couldn't be completed. (OSStatus error -60006.)");
    const failure = new UpdateNotAuthorizedException(null, new ExceptionOptions(cause));

    Assert.areEqual("The update wasn't installed, because macOS didn't get an administrator's password. Choose Restart to update to try again.", failure.message);
    Assert.areEqual(cause, failure.cause);
    Assert.areEqual("UpdateNotAuthorizedException", failure.name);
    Assert.isInstanceOf(failure, UpdateHandoffException);
    Assert.isUndefined(new UpdateNotAuthorizedException().cause);
    Assert.areEqual("The update wasn't installed, because macOS didn't get an administrator's password. Choose Restart to update to try again. "
      + "To stop being asked, install the newest .pkg from https://commitline.noldova.com.", new UpdateNotAuthorizedException("https://commitline.noldova.com").message);
  }
}
