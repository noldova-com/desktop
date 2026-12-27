/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { SaveFailure } from "@noldova/desktop.electron";

@TestClass
export class SaveFailureTests {
  @TestMethod
  public readsTheListAPageSendsWithinItsLimits(): void {
    const sent = { title: "t".repeat(2_000), text: "Disk full", isKept: true };

    const failures = SaveFailure.listFrom([sent, sent, sent, sent, sent, sent]);

    Assert.areEqual(5, failures.length);
    Assert.isFalse(new SaveFailure("Notes couldn't save", "Disk full").isKept);
    Assert.areEqual("1000,Disk full,true", `${failures[0]?.title.length},${failures[0]?.text},${failures[0]?.isKept}`);
  }

  @TestMethod
  public takesNothingFromAValueThatIsNoSuchList(): void {
    const lengths = [undefined, null, "Notes", {}, [null], [{ title: "Notes" }], [{ title: 1, text: "Disk full", isKept: false }], [{ title: "Notes", text: "Disk full" }]].map(t => SaveFailure.listFrom(t).length);

    Assert.areEqual("0,0,0,0,0,0,0,0", lengths.join(","));
  }
}
