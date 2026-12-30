/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { setImmediate } from "node:timers/promises";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { ScrollPosition } from "../../src/models/scroll-position.js";
import { WebViewHistory } from "../../src/models/web-view-history.js";
import { WebViewSavedSession } from "../../src/models/web-view-saved-session.js";
import { WebViewSessionKeeper } from "../../src/services/web-view-session-keeper.js";
import { Condition } from "../fixtures/condition.fixture.js";
import { FakeClock } from "../fixtures/fake-clock.fixture.js";
import { WebViewSessionRecordFixture } from "../fixtures/web-view-session-record.fixture.js";

class KeeperHarness {
  public readonly record: WebViewSessionRecordFixture = new WebViewSessionRecordFixture();
  public readonly clock: FakeClock = new FakeClock();
  public readonly keeper: WebViewSessionKeeper;

  public constructor(saved: WebViewSavedSession | null = null) {
    this.keeper = new WebViewSessionKeeper(this.record, saved, (t, signal) => this.clock.waitAsync(t, signal));
  }
}

@TestClass
export class WebViewSessionKeeperTests {
  @TestMethod
  public async savesOnceTwoSecondsAfterTheFirstOfSeveralChangesAndAgainOnlyWhenTheSessionDiffers(): Promise<void> {
    const { keeper, record, clock } = new KeeperHarness();
    let reads = 0;
    const read = (url: string) => (): Promise<WebViewSavedSession> => {
      reads += 1;
      return Promise.resolve(WebViewSessionKeeperTests.session([url], new ScrollPosition(0, 5)));
    };

    for (let change = 0; change < 3; change++)
      keeper.noteChange(read("a"));
    clock.advance(1999);
    const early = reads;
    clock.advance(1);
    await Condition.waitAsync(() => record.writes.length === 1);
    clock.advance(2000);
    await Condition.waitAsync(() => reads === 2);
    keeper.noteChange(read("b"));
    clock.advance(2000);
    await Condition.waitAsync(() => record.writes.length === 2);

    Assert.areEqual(0, early);
    Assert.areEqual('b 0 {"x":0,"y":5,"anchor":null}', record.lastWrite);
    Assert.areEqual("2000,2000,2000", clock.waits.join(","));
  }

  @TestMethod
  public async savesOnceMoreAfterAChangeThatCameRightBeforeASaveAndWasReadTooEarly(): Promise<void> {
    const { keeper, record, clock } = new KeeperHarness();
    let page = "early";
    const readAsync = (): Promise<WebViewSavedSession> => Promise.resolve(WebViewSessionKeeperTests.session([page]));

    keeper.noteChange(readAsync);
    clock.advance(1900);
    keeper.noteChange(readAsync);
    clock.advance(100);
    await Condition.waitAsync(() => record.writes.length === 1);
    page = "late";
    clock.advance(2000);
    await Condition.waitAsync(() => record.writes.length === 2);
    await setImmediate();

    Assert.areEqual("late 0 null", record.lastWrite);
    Assert.areEqual("2000,2000", clock.waits.join(","));
  }

  @TestMethod
  public savesAtOnceAtTheEndWithTheLastScrollKnownForTheSamePage(): void {
    const { keeper, record } = new KeeperHarness(WebViewSessionKeeperTests.session(["a"], new ScrollPosition(0, 70)));

    keeper.saveLast(WebViewSessionKeeperTests.session(["z", "a"]).history);
    const same = record.lastWrite;
    keeper.saveLast(WebViewSessionKeeperTests.session(["a", "b"]).history);
    const other = record.lastWrite;
    keeper.saveLast(null);

    Assert.areEqual('z a 1 {"x":0,"y":70,"anchor":null}', same);
    Assert.areEqual("a b 1 null", other);
    Assert.areEqual(2, record.writes.length);
  }

  @TestMethod
  public copiesTheLastPageReadOfAViewWhosePageIsGoneOnlyWhenItReadsAhead(): void {
    const last = WebViewSessionKeeperTests.session(["a"], new ScrollPosition(0, 70));
    const { keeper } = new KeeperHarness(last);
    const unwatched = new WebViewSessionKeeper(null, last, () => Promise.resolve());

    const gone = keeper.copyLast(null);
    const shown = keeper.copyLast(WebViewSessionKeeperTests.session(["z", "a"]).history);
    keeper.clear(["a"]);

    Assert.areEqual("a 70", `${gone?.history.currentUrl} ${gone?.scroll?.y}`);
    Assert.areEqual("z,a 70", `${shown?.history.entries.map(t => t.url).join(",")} ${shown?.scroll?.y}`);
    Assert.isNull(keeper.copyLast(null));
    Assert.isNull(new KeeperHarness().keeper.copyLast(null));
    Assert.isNull(unwatched.copyLast(null));
  }

  @TestMethod
  public async readsAheadWithoutFormTextInAViewThatOnlyKeepsItsHistoryForALaterOne(): Promise<void> {
    const clock = new FakeClock();
    const keeper = new WebViewSessionKeeper(null, null, (t, signal) => clock.waitAsync(t, signal), false, true);
    let reads = 0;

    keeper.noteChange(() => {
      reads += 1;
      return Promise.resolve(new WebViewSavedSession(new WebViewHistory([{ url: "a", title: "a", pageState: "typed" }], 0), new ScrollPosition(0, 40)));
    });
    clock.advance(2000);
    await Condition.waitAsync(() => reads === 1);
    await setImmediate();
    const last = keeper.copyLast(null);

    Assert.areEqual("a 40 undefined", `${last?.history.currentUrl} ${last?.scroll?.y} ${last?.history.entries[0]?.pageState}`);
  }

  @TestMethod
  public takesWhatWasRemovedOutOfASavedHistoryThatNeverLoadedToo(): void {
    const state = (text: string): string => Buffer.from(text).toString("base64");
    const saved = new WebViewSavedSession(new WebViewHistory([
      { url: "gone/a", title: "a", pageState: state("own") }, { url: "left/b", title: "b", pageState: state("from gone") }, { url: "left/c", title: "c", pageState: state("own") }
    ], 2), new ScrollPosition(0, 70));
    const [cleared, removed, removedShown] = [new KeeperHarness(saved).keeper, new KeeperHarness(saved).keeper, new KeeperHarness(saved).keeper];

    cleared.clear([]);
    removed.clear([], [Buffer.from("gone")], t => t.startsWith("gone/"));
    removedShown.clear([], [Buffer.from("left")], t => t.startsWith("left/"));

    const rest = removed.copyLast(null);
    Assert.areEqual(`left/b undefined,left/c ${state("own")}`, rest?.history.entries.map(t => `${t.url} ${String(t.pageState)}`).join(","));
    Assert.areEqual("1 70", `${rest?.history.index} ${rest?.scroll?.y}`);
    Assert.isNull(cleared.copyLast(null));
    Assert.isNull(removedShown.copyLast(null));
  }

  @TestMethod
  public savesOnlyWhatComesAfterAClear(): void {
    const { keeper, record } = new KeeperHarness();
    const before = WebViewSessionKeeperTests.session(["a", "b"]).history;
    keeper.saveLast(before);

    keeper.clear(["a", "b"]);
    keeper.saveLast(before);
    const afterClear = record.writes.length;
    keeper.saveLast(WebViewSessionKeeperTests.session(["a", "b", "c"]).history);
    const afterFirst = record.lastWrite;
    keeper.clear(["c"]);
    keeper.saveLast(WebViewSessionKeeperTests.session(["a", "b", "c", "d"]).history);

    Assert.areEqual(1, afterClear);
    Assert.areEqual("c 0 null", afterFirst);
    Assert.areEqual("d 0 null", record.lastWrite);
  }

  @TestMethod
  public savesNoStateThatHoldsAMarkOfWhatWasTakenOutAlsoForAPageOpenedLater(): void {
    const { keeper, record } = new KeeperHarness();
    const state = (text: string): string => Buffer.from(text).toString("base64");
    const entries = [{ url: "a", title: "a", pageState: state("from gone") }, { url: "b", title: "b", pageState: state("own") }];

    keeper.clear([], [Buffer.from("gone")]);
    keeper.clear([], [Buffer.from("gone"), Buffer.from("left")]);
    keeper.saveLast(new WebViewHistory([...entries, { url: "c", title: "c", pageState: state("from left") }], 2));

    Assert.areEqual(`undefined,${state("own")},undefined`, record.writes[0]?.history.entries.map(t => String(t.pageState)).join(","));
  }

  @TestMethod
  public savesAPageAgainOnceItIsVisitedAfterAClearUntilTheNextClear(): void {
    const { keeper, record } = new KeeperHarness();
    const history = WebViewSessionKeeperTests.session(["a", "b", "a"]).history;

    keeper.clear(["a"]);
    keeper.noteVisit("b");
    keeper.saveLast(history);
    const unvisited = record.writes.length;
    keeper.noteVisit("a");
    keeper.saveLast(history);
    const visited = record.lastWrite;
    keeper.clear(["a", "b"]);
    keeper.saveLast(history);

    Assert.areEqual(0, unvisited);
    Assert.areEqual("a b a 2 null", visited);
    Assert.areEqual(1, record.writes.length);
  }

  @TestMethod
  public savesNoMoveWithinAPageThatWasOpenDuringTheClearUntilANewPageLoads(): void {
    const { keeper, record } = new KeeperHarness();
    const saveMove = (address: string, isNewDocument: boolean): number => {
      keeper.noteVisit(address, isNewDocument);
      keeper.saveLast(WebViewSessionKeeperTests.session([address]).history);
      return record.writes.length;
    };

    keeper.clear(["gone/a"], [], t => t.startsWith("gone/"));
    const counts = [saveMove("gone/b", false), saveMove("gone/a", false), saveMove("other", false), saveMove("gone/b", false), saveMove("gone/b", true), saveMove("gone/c", false)];

    Assert.areEqual("0,0,1,1,2,3", counts.join(","));
    Assert.areEqual("gone/c 0 null", record.lastWrite);
  }

  @TestMethod
  public savesNoMoveWithinAPageThatWasOpenWhenEverythingWasCleared(): void {
    const { keeper, record } = new KeeperHarness();

    keeper.clear(["a"]);
    keeper.noteVisit("b", false);
    keeper.saveLast(WebViewSessionKeeperTests.session(["a", "b"]).history);

    Assert.areEqual(0, record.writes.length);
  }

  @TestMethod
  public async savesNothingAfterItStopsOrItsRecordIsDropped(): Promise<void> {
    const { keeper, record, clock } = new KeeperHarness();
    const reading = Promise.withResolvers<WebViewSavedSession | null>();
    keeper.noteChange(() => reading.promise);
    clock.advance(2000);

    keeper.drop();
    reading.resolve(WebViewSessionKeeperTests.session(["a"]));
    await reading.promise;
    keeper.noteChange(() => reading.promise);
    keeper.saveLast(WebViewSessionKeeperTests.session(["a"]).history);

    Assert.areEqual(1, record.drops);
    Assert.areEqual(0, record.writes.length);
    Assert.areEqual(1, clock.waits.length);
  }

  @TestMethod
  public async writesNoReadThatStartedBeforeASaveOverIt(): Promise<void> {
    const { keeper, record, clock } = new KeeperHarness();
    const reading = Promise.withResolvers<WebViewSavedSession | null>();
    keeper.noteChange(() => Promise.resolve(WebViewSessionKeeperTests.session(["older"])));
    clock.advance(2000);
    await setImmediate();
    keeper.noteChange(() => reading.promise);
    clock.advance(2000);
    await setImmediate();

    await keeper.saveNowAsync(WebViewSessionKeeperTests.session(["newer"]));
    reading.resolve(WebViewSessionKeeperTests.session(["old"]));
    await setImmediate();
    const written = record.writes.length;
    keeper.noteChange(() => Promise.resolve(WebViewSessionKeeperTests.session(["older"])));
    clock.advance(2000);
    await setImmediate();

    Assert.areEqual("1,newer,2,older", [written, record.asleep[0]?.history.currentUrl, record.writes.length, record.writes.at(-1)?.history.currentUrl].join(","));
  }

  @TestMethod
  public async readsNothingWhenItStopsBeforeASaveIsDue(): Promise<void> {
    const { keeper, record, clock } = new KeeperHarness();
    let reads = 0;
    keeper.noteChange(() => {
      reads += 1;
      return Promise.resolve(WebViewSessionKeeperTests.session(["a"]));
    });

    keeper.stop();
    clock.advance(2000);
    await setImmediate();

    Assert.areEqual(0, reads);
    Assert.areEqual(0, record.writes.length);
  }

  @TestMethod
  public keepsNothingAndHasNoNameWhenTheViewAskedForNone(): void {
    const clock = new FakeClock();
    const keeper = new WebViewSessionKeeper(null, null, (t, signal) => clock.waitAsync(t, signal));
    let reads = 0;

    keeper.noteChange(() => {
      reads += 1;
      return Promise.resolve(null);
    });
    keeper.saveLast(WebViewSessionKeeperTests.session(["a"]).history);
    keeper.drop();

    Assert.isNull(keeper.name);
    Assert.isNull(keeper.file);
    Assert.isNull(keeper.saved);
    Assert.areEqual(0, reads);
    Assert.areEqual(0, clock.waits.length);
  }

  @TestMethod
  public async keepsTheSessionOfAViewThatSleepsWithoutWhatWasTakenOutAndSavesNothingAfterwards(): Promise<void> {
    const sleeping = new KeeperHarness();
    const emptied = new KeeperHarness();
    const closed = new KeeperHarness();
    sleeping.keeper.clear(["a"]);
    emptied.keeper.clear(["a"]);

    await sleeping.keeper.sleepAsync(WebViewSessionKeeperTests.session(["a", "b"], new ScrollPosition(0, 9)));
    sleeping.keeper.saveLast(WebViewSessionKeeperTests.session(["b", "c"]).history);
    await emptied.keeper.sleepAsync(WebViewSessionKeeperTests.session(["a"]));
    closed.keeper.drop();
    await closed.keeper.sleepAsync(WebViewSessionKeeperTests.session(["a"]));
    await new WebViewSessionKeeper(null, null, () => Promise.resolve()).sleepAsync(WebViewSessionKeeperTests.session(["a"]));

    Assert.areEqual("b", sleeping.record.asleep.flatMap(t => t.history.entries.map(u => u.url)).join(","));
    Assert.areEqual(9, sleeping.record.asleep[0]?.scroll?.y);
    Assert.areEqual("0,0,1,0,1", [sleeping.record.writes.length, emptied.record.asleep.length, emptied.record.drops, closed.record.asleep.length, closed.record.drops].join(","));
  }

  @TestMethod
  public async readsTheChangesOfAViewWhoseFormTextIsKeptForACopyAndWritesNothing(): Promise<void> {
    const clock = new FakeClock();
    const keeper = new WebViewSessionKeeper(null, null, (t, signal) => clock.waitAsync(t, signal), true);
    let reads = 0;

    keeper.noteChange(() => {
      reads += 1;
      return Promise.resolve(WebViewSessionKeeperTests.session(["a"], new ScrollPosition(0, 40)));
    });
    clock.advance(2000);
    await Condition.waitAsync(() => reads === 1);
    await setImmediate();
    const copy = keeper.copy(WebViewSessionKeeperTests.session(["a"]));

    Assert.isNull(keeper.name);
    Assert.areEqual('{"x":0,"y":40,"anchor":null}', JSON.stringify(copy?.scroll));
  }

  @TestMethod
  public copiesNoFormTextOfAViewThatDoesntKeepItNothingClearedAndNoMoreThanAKeptSessionHolds(): void {
    const waitAsync = (): Promise<void> => Promise.resolve();
    const states = (count: number, state: string): WebViewSavedSession =>
      new WebViewSavedSession(new WebViewHistory(Array.from({ length: count }, (_, t) => ({ url: `p${t}`, title: `p${t}`, pageState: state })), count - 1), null);
    const describe = (copy: WebViewSavedSession | null): string => Object.isNull(copy) ? "none" : `${copy.history.entries.length} ${copy.history.index} ${copy.history.entries.at(-1)?.pageState}`;
    const keeping = new WebViewSessionKeeper(null, null, waitAsync, true);
    const plain = new WebViewSessionKeeper(null, null, waitAsync);

    const copies = [keeping.copy(states(2, "typed")), plain.copy(states(2, "typed")), keeping.copy(states(80, "typed")), keeping.copy(states(2, "x".repeat(2 ** 20)))];
    keeping.clear(["p0"]);
    const rest = keeping.copy(states(2, "typed"));
    keeping.clear(["p1"]);

    Assert.areEqual("2 1 typed|2 1 undefined|50 49 typed|1 0 undefined|1 0 typed|none", [...copies, rest, keeping.copy(states(2, "typed"))].map(t => describe(t)).join("|"));
  }

  @TestMethod
  public copiesNeitherAnEntryNorAStateThatNamesWhatWasTakenOut(): void {
    const keeper = new WebViewSessionKeeper(null, null, () => Promise.resolve(), true);
    const state = (text: string): string => Buffer.from(text).toString("base64");
    const entries = [{ url: "gone", title: "gone", pageState: state("own") }, { url: "a", title: "a", pageState: state("from gone") }, { url: "b", title: "b", pageState: state("own") }];

    keeper.clear(["gone"], [Buffer.from("gone")]);
    const copy = keeper.copy(new WebViewSavedSession(new WebViewHistory(entries, 2), null));

    Assert.areEqual(`a undefined,b ${state("own")}`, copy?.history.entries.map(t => `${t.url} ${String(t.pageState)}`).join(","));
  }

  private static session(urls: readonly string[], scroll: ScrollPosition | null = null): WebViewSavedSession {
    return new WebViewSavedSession(new WebViewHistory(urls.map(t => ({ url: t, title: t })), urls.length - 1), scroll);
  }
}
