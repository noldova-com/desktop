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
import { ModuleAppUpdates } from "../../../src/services/lifetime/module-app-updates.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";

@TestClass
export class ModuleAppUpdatesTests {
  @TestMethod
  public tellsAPartThatStartsLateThatAnUpdateIsBeingPrepared(): void {
    const updates = new AppUpdates(new TextOutputFixture());
    updates.begin();

    const late = new ModuleAppUpdates(updates, [], new AbortController().signal);
    const during = late.isPreparing;
    updates.end();

    Assert.isTrue(during);
    Assert.isFalse(late.isPreparing);
  }

  @TestMethod
  public stopsTellingAListenerOnceItIsRemovedOrTheModulesRegistrationsAreDisposed(): void {
    const updates = new AppUpdates(new TextOutputFixture());
    const registrations: Disposable[] = [];
    const part = new ModuleAppUpdates(updates, registrations, new AbortController().signal);
    const heard: string[] = [];
    const remove = part.onChanged(() => heard.push("removed"));
    part.onChanged(() => heard.push("kept"));

    updates.begin();
    remove();
    updates.end();
    for (const registration of registrations)
      registration[Symbol.dispose]();
    updates.begin();

    Assert.areEqual("removed|kept|kept", heard.join("|"));
  }

  @TestMethod
  public tellsAStoppedPartNothing(): void {
    const updates = new AppUpdates(new TextOutputFixture());
    const registrations: Disposable[] = [];
    const part = new ModuleAppUpdates(updates, registrations, AbortSignal.abort());
    let heard = 0;

    const remove = part.onChanged(() => heard++);
    updates.begin();
    remove();

    Assert.areEqual(0, heard);
    Assert.areEqual(0, registrations.length);
  }
}
