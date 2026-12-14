/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { ErrorText } from "../../../src/services/diagnostics/error-text.js";
import { UnreadableErrorFixture } from "../../fixtures/unreadable-error.fixture.js";

@TestClass
export class ErrorTextTests {
  @TestMethod
  public describesAnErrorWithItsStackAndOneThatCannotBeInspectedByAFixedText(): void {
    Assert.isTrue(ErrorText.describe(new RangeError("The run broke.")).startsWith("RangeError: The run broke.\n    at "));
    Assert.areEqual("an error the runtime cannot describe", ErrorText.describe(new UnreadableErrorFixture("unread")));
  }
}
