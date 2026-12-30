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
  public async killsAProgramThatStillRunsOnlyOnceItsLineIsWritten(): Promise<void> {
    for (const [resources, open, role] of [[["Timeout", "FSReqPromise"], "Timeout, FSReqPromise", "runtime"], [[], "nothing that Node.js lists", "terminal host"]] as const) {
      const program = new EndingProgramFixture(resources);

      ExitGuard.start(program, 1, role);
      await WaitFixture.untilAsync(() => program.actions.length > 0, 5_000);
      const before = program.actions.join("|");
      program.flush();

      const line = `The ${role} stopped, but its process still ran 1 ms later, so it was ended. Its exit code would have been 1. Still open: ${open}.\n`;
      Assert.areEqual(line, before);
      Assert.areEqual(`${line}|kill 4242 SIGKILL`, program.actions.join("|"));
    }
  }
}
