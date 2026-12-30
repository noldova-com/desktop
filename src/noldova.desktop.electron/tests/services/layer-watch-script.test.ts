/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { FakeLayerPage } from "../fixtures/fake-layer-page.fixture.js";

@TestClass
export class LayerWatchScriptTests {
  private readonly page: FakeLayerPage = new FakeLayerPage();
  private readonly answers: string[] = [];

  @TestMethod
  @TestData("page", "page", "true")
  @TestData("body", "body", "true")
  @TestData("root", "root", "true")
  @TestData("row", "row", "false")
  @TestData("row", "page", "false")
  @TestData("page", "row", "false")
  public async saysAPressMetNothingOnlyWhenBothItsEventsDid(first: string, second: string, isEmpty: string): Promise<void> {
    this.ask("before", 40);
    this.page.point("pointerdown", first, 40);
    this.page.press(second, 40, { shiftKey: true, metaKey: true });
    this.page.finishTask();
    this.page.point("pointerdown", first, 50);
    this.page.press(second, 50, { ctrlKey: true, altKey: true, detail: 2 });
    this.page.finishTask();
    this.ask("after", 50, 0, 2);
    await LayerWatchScriptTests.settleAsync();

    Assert.areEqual(`before ${isEmpty} shift+meta,after ${isEmpty} control+alt`, this.answers.join(","));
  }

  @TestMethod
  public async answersForAPressARowKeptToItselfWithNoAndForTheNextOneThereWithItsOwn(): Promise<void> {
    this.ask("row", 40);
    this.page.point("pointerdown", "row", 40);
    this.page.finishTask();
    this.ask("empty", 40);
    this.page.point("pointerdown", "page", 40);
    this.page.press("page", 40, { shiftKey: true });
    this.page.finishTask();
    await LayerWatchScriptTests.settleAsync();

    Assert.areEqual("row false ,empty true shift", this.answers.join(","));
  }

  @TestMethod
  public async answersAForgottenPressWithNoAndTheNextOneThereWithItsOwn(): Promise<void> {
    this.page.point("pointerdown", "page", 40);
    this.page.press("page", 40);
    this.page.forget();
    this.ask("first", 40);
    this.page.forget();
    this.page.point("pointerdown", "row", 40);
    this.ask("row", 40);
    this.page.forget();
    this.page.finishTask();
    this.ask("second", 40);
    this.page.point("pointerdown", "page", 40);
    this.page.press("page", 40);
    await LayerWatchScriptTests.settleAsync();

    Assert.areEqual("first false ,row false ,second true ", this.answers.join(","));
  }

  @TestMethod
  public async hearsASecondButtonsPressWhileTheFirstIsHeldAndNoMoveAndNoRelease(): Promise<void> {
    this.ask("left", 40);
    this.page.point("pointerdown", "page", 40);
    this.page.press("page", 40);
    this.ask("right", 60, 2);
    this.page.point("pointermove", "page", 50, { button: -1 });
    this.page.point("pointermove", "page", 60, { button: 2, buttons: 3 });
    this.page.press("page", 60, { button: 2 });
    this.page.point("pointermove", "page", 60, { button: 2, buttons: 1 });
    this.page.finishTask();
    await LayerWatchScriptTests.settleAsync();

    Assert.areEqual("left true ,right true ", this.answers.join(","));
  }

  @TestMethod
  @TestData("made by a page")
  @TestData("of another button")
  @TestData("elsewhere")
  @TestData("of another count")
  @TestData("by touch")
  public async neverAnswersWithAnotherPress(kind: string): Promise<void> {
    const x = kind === "elsewhere" ? 42 : 40;
    this.ask("asked", 40);
    this.page.point("pointerdown", "page", x, kind === "made by a page" ? { isTrusted: false } : kind === "by touch" ? { pointerType: "touch" } : {});
    this.page.press("page", x, { isTrusted: kind !== "made by a page", button: kind === "of another button" ? 2 : 0, detail: kind === "of another count" ? 2 : 1 });
    this.page.finishTask();
    await LayerWatchScriptTests.settleAsync();
    const early = this.answers.length;
    this.page.point("pointerdown", "page", 40);
    this.page.press("page", 40);
    await LayerWatchScriptTests.settleAsync();

    Assert.areEqual(kind === "of another button" ? "1|asked false " : "0|asked true ", [early, this.answers.join(",")].join("|"));
  }

  @TestMethod
  public async answersAnEarlierPressThePageNeverGotWithNoAsALaterOneComes(): Promise<void> {
    this.ask("lost", 20);
    this.ask("later", 40);
    this.page.point("pointerdown", "page", 40);
    this.page.press("page", 40);
    await LayerWatchScriptTests.settleAsync();

    Assert.areEqual("lost false ,later true ", this.answers.join(","));
  }

  @TestMethod
  @TestData("pointerup", 0, 0, "lost false ,next true ")
  @TestData("pointermove", 0, 2, "lost false ,next true ")
  @TestData("pointercancel", -1, 0, "lost false ,next true ")
  @TestData("pointerup", 2, 0, "")
  @TestData("pointermove", 0, 1, "")
  public async endsAPressWhoseStartItNeverHeardAsItsButtonComesUpSoTheNextOneThereGetsItsOwnAnswer(type: string, button: number, buttons: number, expected: string): Promise<void> {
    this.ask("lost", 40);
    this.page.press("page", 40);
    this.page.point(type, "page", 40, { button, buttons, isTrusted: expected.length > 0 });
    await LayerWatchScriptTests.settleAsync();
    if (expected.length > 0) {
      this.ask("next", 40);
      this.page.point("pointerdown", "page", 40);
      this.page.press("page", 40);
      await LayerWatchScriptTests.settleAsync();
    }

    Assert.areEqual(expected, this.answers.join(","));
  }

  @TestMethod
  public async keepsAPressAskedBeforeThePageHeardTheEarlierOnesButtonComeUp(): Promise<void> {
    this.ask("first", 40);
    this.page.point("pointerdown", "page", 40);
    this.page.press("page", 40);
    this.ask("second", 40, 0, 2);
    this.page.point("pointerup", "page", 40, { buttons: 0 });
    this.page.point("pointerdown", "page", 40);
    this.page.press("page", 40, { detail: 2 });
    await LayerWatchScriptTests.settleAsync();

    Assert.areEqual("first true ,second true ", this.answers.join(","));
  }

  @TestMethod
  public async answersTwoAlikePressesWithNoWhenItCantTellThemApartAndGivesTheNextOneNeithersAnswer(): Promise<void> {
    this.ask("first", 40);
    this.ask("second", 40);
    this.page.point("pointerdown", "page", 40);
    this.page.press("page", 40, { shiftKey: true });
    this.page.point("pointerdown", "page", 40);
    this.page.press("page", 40);
    this.ask("third", 40);
    this.page.point("pointerdown", "row", 40);
    this.page.finishTask();
    await LayerWatchScriptTests.settleAsync();

    Assert.areEqual("first false ,second false ,third false ", this.answers.join(","));
  }

  @TestMethod
  public async forgetsAPressAndAQuestionAfterFiveSeconds(): Promise<void> {
    this.page.point("pointerdown", "page", 40);
    this.page.press("page", 40);
    this.page.age();
    this.ask("old", 40);
    this.page.age();
    this.ask("new", 40);
    this.page.point("pointerdown", "page", 40);
    this.page.press("page", 40, { shiftKey: true });
    await LayerWatchScriptTests.settleAsync();

    Assert.areEqual("new true shift", this.answers.join(","));
  }

  private ask(name: string, x: number, button: number = 0, count: number = 1): void {
    void this.page.ask(x, button, count).then(t => {
      const { isEmpty, modifiers } = t as { isEmpty: boolean; modifiers: string[] };
      this.answers.push(`${name} ${isEmpty} ${modifiers.join("+")}`);
    });
  }

  private static settleAsync(): Promise<void> {
    return new Promise(resolve => {
      setImmediate(resolve);
    });
  }
}
