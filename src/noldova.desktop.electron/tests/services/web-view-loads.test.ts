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
    this.loads.hear();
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
    this.loads.noteDocument();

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
    const results: string[] = [];
    for (const [starts, came, found] of [[false, null, "one"], [true, null, "one"], [true, null, "blank"], [true, null, null], [true, "one", "one"]] as const) {
      this.loads.leave();
      if (starts)
        this.call("one");
      const asks = this.loads.hear();
      if (!Object.isNull(came))
        this.show(came);
      results.push(`${asks} ${this.loads.noteFound(found)}`);
    }

    Assert.areEqual("false false,true true,true false,true false,true false", results.join(","));
  }

  @TestMethod
  public keepsAPageItFoundWhenItsOwnNewsComesOnlyAfterThatButNotForTheNextUnheardPage(): void {
    this.call("one");
    this.loads.hear();
    this.loads.noteFound("one");
    this.loads.noteDocument();
    const found = this.loads.shown;
    this.loads.noteDocument();

    Assert.areEqual("1 undefined", [found, this.loads.shown].map(String).join(" "));
  }

  @TestMethod
  public keepsTheShownPagesLoadWhileItLosesTheEngineUntilAnUnheardPageOrErrorPageComes(): void {
    const results: string[] = [];
    for (const news of ["none", "document", "failure"]) {
      this.loads.leave();
      this.loads.hear();
      this.call("one");
      this.show("one");
      this.loads.noteFailure();
      this.loads.lose();
      if (news === "document")
        this.loads.noteDocument();
      if (news === "failure")
        this.loads.noteFailure();
      results.push(String(this.loads.shown));
    }

    Assert.areEqual("1,undefined,undefined", results.join(","));
  }

  @TestMethod
  public namesTheErrorPageOfALoadThatFailed(): void {
    this.call("one");
    this.loads.noteCommit("one");
    this.loads.noteFailure();

    Assert.areEqual(1, this.loads.shown);
  }

  @TestMethod
  public forgetsLoadsThatShowedNoPageOnceLoadingStoppedButNotOneThatMayStillCome(): void {
    this.loads.hear();
    this.call("shown");
    this.show("shown");
    for (let index = 0; index < 100; index += 1) {
      this.call(`download ${index}`);
      this.loads.noteStop();
    }
    const kept = this.count();
    this.call("late");
    this.call("newer");
    this.loads.noteCommit("late");
    this.loads.noteStop();
    this.loads.noteDocument();
    const late = this.loads.shown;
    this.show("newer");

    Assert.areEqual("1 102 103", [kept, late, this.loads.shown].join(" "));
  }

  @TestMethod
  public keepsTheStartsWhileItStillLooksForTheFirstPageAndTheNewestAtAStop(): void {
    this.call("one");
    this.call("other");
    this.loads.noteStop();
    this.loads.hear();
    this.loads.noteStop();
    const isFound = this.loads.noteFound("one");
    this.loads.run(this.loads.take(), () => {
      this.loads.noteStart("two", false);
      this.loads.noteStop();
    });
    this.loads.noteStop();
    this.show("two");

    Assert.areEqual("true 3", `${isFound} ${this.loads.shown}`);
  }

  private count(): number {
    const starts: unknown = Reflect.get(this.loads, "starts");
    return starts instanceof Map ? starts.size : -1;
  }

  private call(loader: string): boolean {
    return this.loads.run(this.loads.take(), () => this.loads.noteStart(loader, false));
  }

  private show(loader: string): void {
    this.loads.noteCommit(loader);
    this.loads.noteDocument();
  }
}
