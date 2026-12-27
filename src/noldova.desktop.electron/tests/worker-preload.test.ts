/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { Resources } from "../src/resources.js";
import { WorkerPreloadFixture } from "./fixtures/worker-preload.fixture.js";

@TestClass
export class WorkerPreloadTests {
  private static readonly LEFT: string = "[typeof WebTransport, typeof BackgroundFetchManager, \"backgroundFetch\" in ServiceWorkerRegistration.prototype].join()";

  @TestMethod
  public leavesOutWhatPagesDontHaveBeforeItAsksForTheProfilesScriptAndRunsThat(): void {
    const preload = new WorkerPreloadFixture();

    preload.load("const hidden = 1; globalThis.marked = hidden + 1;");

    Assert.areEqual(`ask ${Resources.workerScriptChannel} undefined`, preload.calls.join("|"));
    Assert.areEqual("undefined,undefined,false", preload.read(WorkerPreloadTests.LEFT));
    Assert.areEqual("2 undefined", preload.read("`${marked} ${typeof hidden}`"));
    Assert.isTrue(preload.ran[0]?.includes(Resources.absentInWorkerScript) === true);
  }

  @TestMethod
  public runsNothingMoreForAProfileWithoutAScript(): void {
    const preload = new WorkerPreloadFixture();

    preload.load(null);

    Assert.areEqual(1, preload.ran.length);
    Assert.areEqual(1, preload.calls.length);
  }

  @TestMethod
  public asksAgainUntilTheAppAnswersWithAScriptOrWithNone(): void {
    const ask = `ask ${Resources.workerScriptChannel} undefined`;
    const withScript = new WorkerPreloadFixture();
    const withoutScript = new WorkerPreloadFixture();

    withScript.load({ error: "reply was never sent" }, undefined, "globalThis.marked = 1;");
    withoutScript.load({ error: "reply was never sent" }, null);

    Assert.areEqual([ask, ask, ask].join("|"), withScript.calls.join("|"));
    Assert.areEqual("1", withScript.read("marked"));
    Assert.areEqual([ask, ask].join("|"), withoutScript.calls.join("|"));
    Assert.areEqual(1, withoutScript.ran.length);
  }

  @TestMethod
  public tellsTheAppOfAScriptThatFailsAndKeepsWhatItLeftOut(): void {
    for (const script of ["this is no script (", "throw new Error(\"Broken\");"]) {
      const preload = new WorkerPreloadFixture();

      preload.load(script);

      Assert.areEqual(`send ${Resources.workerScriptFailedChannel}`, preload.calls[1]);
      Assert.areEqual("undefined,undefined,false", preload.read(WorkerPreloadTests.LEFT));
    }
  }
}
