/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { AppUpdates } from "../../../src/services/lifetime/app-updates.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";

@TestClass
export class AppUpdatesTests {
  @TestMethod
  public tellsEachStartAndEndOnceWithTheStateAlreadyChanged(): void {
    const updates = new AppUpdates(new TextOutputFixture());
    const heard: boolean[] = [];
    updates.onChanged(() => heard.push(updates.isPreparing));
    const before = updates.isPreparing;

    updates.end();
    updates.begin();
    updates.begin();
    updates.end();
    updates.end();

    Assert.isFalse(before);
    Assert.areEqual("true|false", heard.join("|"));
  }

  @TestMethod
  public stopsTellingARemovedListenerAlsoOneAnotherListenerRemoves(): void {
    const updates = new AppUpdates(new TextOutputFixture());
    const heard: string[] = [];
    const removed: Disposable[] = [];
    updates.onChanged(() => {
      heard.push("first");
      for (const registration of removed)
        registration[Symbol.dispose]();
    });
    removed.push(updates.onChanged(() => heard.push("second")));

    updates.begin();
    updates.end();

    Assert.areEqual("first|first", heard.join("|"));
  }

  @TestMethod
  public reportsAFailingListenerAndTellsTheRest(): void {
    const diagnostics = new TextOutputFixture();
    const updates = new AppUpdates(diagnostics);
    let heard = 0;
    updates.onChanged(() => {
      throw new RangeError("The list is full.");
    });
    updates.onChanged(() => heard++);

    updates.begin();

    Assert.areEqual(1, heard);
    Assert.areEqual("A part failed to hear that an update's preparation started or was given up: RangeError: The list is full.\n", diagnostics.text);
  }
}
