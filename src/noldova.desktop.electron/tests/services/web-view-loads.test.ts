/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { WebViewLoads } from "../../src/services/web-view-loads.js";

@TestClass
export class WebViewLoadsTests {
  private readonly loads: WebViewLoads = new WebViewLoads();

  @TestMethod
  public namesTheCallWhoseStartThePageCameFromAndNoneForAStartOutsideACallOrOneItNeverHeard(): void {
    const before = this.loads.shown;
    const isNamed = this.call("one");
    this.show("one");
    const called = this.loads.shown;
    this.loads.noteStart("link", false);
    this.show("link");
    const own = this.loads.shown;
    this.show("unheard");

    Assert.areEqual("undefined true 1 null undefined", [before, isNamed, called, own, this.loads.shown].map(String).join(" "));
  }

  @TestMethod
  public keepsTheShownPagesLoadUntilTheNextPageIsInItsPlace(): void {
    this.call("one");
    this.show("one");
    this.call("two");
    const loading = this.loads.shown;
    this.loads.noteCommit("two");
    const committing = this.loads.shown;
    this.loads.noteShown();
    this.loads.noteShown();

    Assert.areEqual("1 1 2", [loading, committing, this.loads.shown].join(" "));
  }

  @TestMethod
  public namesAnOlderPageThatComesAfterANewerLoadStartedAndThenTheNewer(): void {
    this.call("old");
    this.call("new");
    this.show("old");
    const late = this.loads.shown;
    this.show("new");

    Assert.areEqual("1 2", [late, this.loads.shown].join(" "));
  }

  @TestMethod
  public saysThatACallStartedNothingWhenTheEngineNamedNoStartAlsoAfterItFailed(): void {
    const isNamed = this.loads.run(this.loads.take(), () => undefined);
    Assert.throws(() => this.loads.run(this.loads.take(), () => {
      throw new Error("The page is gone.");
    }), Error);
    this.loads.noteStart("link", false);
    this.show("link");

    Assert.areEqual("false null 2", [isNamed, this.loads.shown, this.loads.newest].map(String).join(" "));
  }

  @TestMethod
  public givesAnExpectedReloadItsNumberButNoOtherStartAndOnlyOnce(): void {
    const results: string[] = [];
    for (const starts of [[true], [false], [false, true], [true, true]]) {
      this.loads.expectReload(this.loads.take());
      for (const isReload of starts) {
        this.loads.noteStart("page", isReload);
        this.show("page");
        results.push(String(this.loads.shown));
      }
    }

    Assert.areEqual("1,null,null,null,4,null", results.join(","));
  }

  @TestMethod
  public findsAPageItMissedOnlyWhenItHeardItsStartAndNoPageCameMeanwhile(): void {
    const isMissingBefore = this.loads.missesPage;
    this.call("one");
    const isMissing = this.loads.missesPage;
    const blank = this.loads.noteFound("blank");
    const found = this.loads.noteFound("one");
    const again = this.loads.noteFound("one");
    this.loads.lose();
    this.loads.noteCommit("two");
    const late = this.loads.noteFound("one");

    Assert.areEqual("false true false true false false", [isMissingBefore, isMissing, blank, found, again, late].join(" "));
  }

  @TestMethod
  public forgetsTheShownPageWhenItLosesTheEngineUntilItIsFoundAgain(): void {
    this.call("one");
    this.show("one");
    this.loads.lose();
    const lost = [this.loads.shown, this.loads.shownLast, this.loads.missesPage];
    this.loads.noteFound("one");
    const found = this.loads.shown;
    this.loads.leave();
    this.loads.leave();

    Assert.areEqual("undefined 1 true 1 undefined 1 false", [...lost, found, this.loads.shown, this.loads.shownLast, this.loads.missesPage].map(String).join(" "));
  }

  @TestMethod
  public showsAPageAgainInANewViewWithTheLoadItHadEvenWhenThatIsNoCallOrUnknown(): void {
    const results: string[] = [];
    for (const load of [3, null, undefined]) {
      this.loads.leave();
      this.loads.resume(load);
      this.loads.run(this.loads.shownLast, () => this.loads.noteStart("again", false));
      this.show("again");
      results.push(String(this.loads.shown));
    }

    Assert.areEqual("3,null,undefined", results.join(","));
  }

  private call(loader: string): boolean {
    return this.loads.run(this.loads.take(), () => this.loads.noteStart(loader, false));
  }

  private show(loader: string): void {
    this.loads.noteCommit(loader);
    this.loads.noteShown();
  }
}
