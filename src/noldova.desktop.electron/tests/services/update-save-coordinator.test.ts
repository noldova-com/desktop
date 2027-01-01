/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentOutOfRangeException } from "@noldova/context.exceptions";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { UpdateSaveCoordinator } from "@noldova/desktop.electron";

@TestClass
export class UpdateSaveCoordinatorTests {
  @TestMethod
  @TestData(0)
  @TestData(1.5)
  public needsAPositiveWholeTimeout(timeout: number): void {
    Assert.throws(() => new UpdateSaveCoordinator(() => true, timeout), ArgumentOutOfRangeException);
  }

  @TestMethod
  public async passesOnWhatTheWindowCouldNotSave(): Promise<void> {
    const requestIds: string[] = [];
    const coordinator = new UpdateSaveCoordinator(t => requestIds.push(t) > 0, 60000);

    const first = coordinator.requestAsync(1);
    const second = coordinator.requestAsync(1);

    Assert.areNotEqual(requestIds[0], requestIds[1]);
    Assert.isTrue(coordinator.answer(requestIds[1], []));
    Assert.isTrue(coordinator.answer(requestIds[0], ["Notes couldn't save"]));
    Assert.isFalse(coordinator.answer(requestIds[0], []));
    Assert.areEqual("Notes couldn't save", (await first).join("|"));
    Assert.areEqual(0, (await second).length);
  }

  @TestMethod
  public async ignoresAnswersThatDoNotMatchARequest(): Promise<void> {
    const requestIds: string[] = [];
    const coordinator = new UpdateSaveCoordinator(t => requestIds.push(t) > 0, 60000);

    const problems = coordinator.requestAsync(1);

    Assert.isFalse(coordinator.answer("another", []));
    Assert.isFalse(coordinator.answer(42, []));
    Assert.isFalse(coordinator.answer(requestIds[0], "Notes couldn't save"));
    Assert.isFalse(coordinator.answer(requestIds[0], [42]));
    Assert.isTrue(coordinator.answer(requestIds[0], []));
    Assert.areEqual(0, (await problems).length);
  }

  @TestMethod
  public async countsAWindowThatIsGoneAsNotSaved(): Promise<void> {
    const gone = new UpdateSaveCoordinator(() => false, 60000);
    const released = new UpdateSaveCoordinator(() => true, 60000);

    const waiting = released.requestAsync(2);
    released.release();

    Assert.areEqual("Window 1 closed before it saved.", (await gone.requestAsync(1)).join("|"));
    Assert.areEqual("Window 2 closed before it saved.", (await waiting).join("|"));
  }

  @TestMethod
  public async countsAWindowThatDoesNotAnswerInTimeAsNotSaved(): Promise<void> {
    const coordinator = new UpdateSaveCoordinator(() => true, 1);

    Assert.areEqual("Window 1 did not finish saving within 5 seconds.", (await coordinator.requestAsync(1)).join("|"));
  }

  @TestMethod
  public async namesTheModulesItAsksAboutAndCountsOnlyAWindowThatIsStillThereAsNotSaved(): Promise<void> {
    const asked: string[] = [];
    const failure = { title: "Notes", text: "The disk is full.", isKept: false, isSaving: false, drafts: [] };
    const coordinator: UpdateSaveCoordinator = new UpdateSaveCoordinator((t, u) => {
      asked.push(JSON.stringify(u));
      const answers: readonly unknown[] = Object.isNull(u) ? [["Notes couldn't save"]] : [null, ["Notes couldn't save"], [failure]];
      return answers.map(v => coordinator.answer(t, v)).join(",").endsWith("true");
    }, 60000);
    const gone = new UpdateSaveCoordinator(() => false, 60000);
    const silent = new UpdateSaveCoordinator(() => true, 1);

    const problems = [await coordinator.requestModulesAsync(["notes", "tasks"]), await gone.requestModulesAsync(["notes"]), await silent.requestModulesAsync(["notes"])];
    await coordinator.requestAsync(1);

    Assert.areEqual(JSON.stringify([[failure], [], [{ title: "", text: "", isKept: false, isSaving: false, drafts: ["silent after 0"] }]]), JSON.stringify(problems));
    Assert.areEqual("[\"notes\",\"tasks\"],null", asked.join(","));
  }

  @TestMethod
  public async takesAFailureOfEachModuleItAskedAboutAndNoAnswerWithMore(): Promise<void> {
    const failures = Array.from({ length: 7 }, (_t, u) => ({ title: `Notes ${u}`, text: "The disk is full.", isKept: false, isSaving: false, drafts: [`${u} 0`] }));
    const taken: boolean[] = [];
    const coordinator: UpdateSaveCoordinator = new UpdateSaveCoordinator(t => {
      taken.push(coordinator.answer(t, failures), coordinator.answer(t, failures.slice(1)));
      return true;
    }, 60000);

    const problems = await coordinator.requestModulesAsync(failures.slice(1).map(t => t.title));

    Assert.areEqual("false,true", taken.join(","));
    Assert.areEqual(JSON.stringify(failures.slice(1)), JSON.stringify(problems));
  }

  @TestMethod
  public async tellsASilenceFromOneAfterTheWindowAnsweredSomethingLate(): Promise<void> {
    const ids: string[] = [];
    const coordinator = new UpdateSaveCoordinator(t => ids.push(t) > 0, 1);
    const silences: string[] = [];

    for (const isAnsweredLate of [false, true, false]) {
      silences.push(JSON.stringify((await coordinator.requestModulesAsync(["notes"])).map(t => t.drafts)));
      if (isAnsweredLate)
        coordinator.answer(ids.at(-1), []);
    }

    Assert.areEqual(silences[0], silences[1]);
    Assert.areNotEqual(silences[1], silences[2]);
  }
}
