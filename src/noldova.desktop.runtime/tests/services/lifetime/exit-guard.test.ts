/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { ExitGuard } from "../../../src/services/lifetime/exit-guard.js";
import { EndingProgramFixture } from "../../fixtures/ending-program.fixture.js";
import { WaitFixture } from "../../fixtures/wait.fixture.js";

@TestClass
export class ExitGuardTests {
  @TestMethod
  public async killsAProgramWithAnOpenFileOrNameLookupRequestOnlyOnceItsLineIsWritten(): Promise<void> {
    for (const request of ["FSReqPromise", "FSReqCallback", "CloseReq", "GetAddrInfoReqWrap", "GetNameInfoReqWrap"]) {
      const program = new EndingProgramFixture(["Timeout", request]);

      ExitGuard.start(program, 1);
      await WaitFixture.untilAsync(() => program.actions.length > 0, 5_000);
      const before = program.actions.join("|");
      program.flush();

      const line = "The runtime stopped, but its process still ran 1 ms later with a file or name lookup request that didn't end, so it was killed. "
        + `Its exit code would have been 1. Still open: Timeout, ${request}.\n`;
      Assert.areEqual(line, before);
      Assert.areEqual(`${line}|kill 4242 SIGKILL`, program.actions.join("|"));
    }
  }

  @TestMethod
  public async exitsAProgramThatHoldsAnythingElse(): Promise<void> {
    const program = new EndingProgramFixture(["Timeout", "PipeWrap", "MessagePort"]);

    ExitGuard.start(program, 1);
    await WaitFixture.untilAsync(() => program.actions.length > 1, 5_000);

    Assert.areEqual("The runtime stopped, but its process still ran 1 ms later, so it was ended. Still open: Timeout, PipeWrap, MessagePort.\n|exit", program.actions.join("|"));
  }
}
