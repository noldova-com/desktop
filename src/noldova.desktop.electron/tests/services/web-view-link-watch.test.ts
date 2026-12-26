/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { setImmediate as yieldTurn } from "node:timers/promises";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { WebViewPoint } from "../../src/models/web-view-point.js";
import { WebViewLinkWatch } from "../../src/services/web-view-link-watch.js";
import { FakeClock } from "../fixtures/fake-clock.fixture.js";

@TestClass
export class WebViewLinkWatchTests {
  private static readonly FIRST: string = "https://example.com/first";
  private static readonly SECOND: string = "https://example.com/second";

  private readonly clock: FakeClock = new FakeClock();
  private readonly told: (string | null)[] = [];
  private readonly watch: WebViewLinkWatch = new WebViewLinkWatch(t => this.told.push(t?.address ?? null), (t, signal) => this.clock.waitAsync(t, signal));

  @TestMethod
  public async tellsNothingAndWaitsForNothingWhileNobodyWatches(): Promise<void> {
    this.watch.note(WebViewLinkWatchTests.FIRST);
    this.watch.notePerson(null);
    this.watch.end();
    await this.elapseAsync();
    this.watch.follow(true);
    this.watch.follow(false);
    this.watch.note(WebViewLinkWatchTests.FIRST);
    await this.elapseAsync();

    this.expect([null]);
    Assert.areEqual(0, this.clock.waits.length);
  }

  @TestMethod
  public async tellsOnlyTheNewestAddressAndAtMostOnceAFrame(): Promise<void> {
    this.watch.follow(true);

    for (let index = 0; index < 100; index++)
      this.watch.note(`https://example.com/${index}`);
    this.watch.note(WebViewLinkWatchTests.FIRST);
    this.clock.advance(15);
    await yieldTurn();
    const early = this.told.length;
    this.clock.advance(1);
    await yieldTurn();
    this.watch.note(WebViewLinkWatchTests.FIRST);
    this.watch.note(WebViewLinkWatchTests.SECOND);
    await this.elapseAsync();
    this.watch.note(String.empty);
    await this.elapseAsync();

    Assert.areEqual(1, early);
    this.expect([null, WebViewLinkWatchTests.FIRST, WebViewLinkWatchTests.SECOND, null]);
    Assert.areEqual("16,16,16", this.clock.waits.join(","));
  }

  @TestMethod
  public async tellsNothingWhenTheAddressIsBackAtWhatItToldOnceTheFrameEnds(): Promise<void> {
    this.watch.follow(true);

    this.watch.note(WebViewLinkWatchTests.FIRST);
    this.watch.note(String.empty);
    await this.elapseAsync();

    this.expect([null]);
  }

  @TestMethod
  public async tellsNoAddressAnAgentBringsAlsoOnceThePersonMovesTheMouseButTheNextOneTheyReach(): Promise<void> {
    this.watch.follow(true);

    this.watch.note(WebViewLinkWatchTests.FIRST);
    await this.elapseAsync();
    this.watch.noteAgent();
    await this.elapseAsync();
    this.watch.note(WebViewLinkWatchTests.SECOND);
    await this.elapseAsync();
    const whileAgent = this.told.length;
    this.watch.notePerson(null);
    await this.elapseAsync();
    this.watch.note(WebViewLinkWatchTests.FIRST);
    await this.elapseAsync();
    this.watch.note(WebViewLinkWatchTests.SECOND);
    await this.elapseAsync();

    Assert.areEqual(3, whileAgent);
    this.expect([null, WebViewLinkWatchTests.FIRST, null, WebViewLinkWatchTests.FIRST, null]);
  }

  @TestMethod
  @TestData("press")
  @TestData("gone")
  @TestData("page")
  public async countsTheLinkAnAgentHadBroughtOnceThePersonPressesSomethingOrTheLinkWasGoneOrThePageIsAnother(end: string): Promise<void> {
    this.watch.follow(true);
    this.watch.noteAgent();
    this.watch.note(WebViewLinkWatchTests.SECOND);
    this.watch.notePerson(null);

    if (end === "press")
      this.watch.notePress();
    else if (end === "gone")
      this.watch.note(String.empty);
    else
      this.watch.noteDocument(true);
    this.watch.note(WebViewLinkWatchTests.SECOND);
    await this.elapseAsync();

    this.expect([null, WebViewLinkWatchTests.SECOND]);
  }

  @TestMethod
  public async tellsThatNoAddressIsThereOnceThePageEndsAndForgetsTheOneItHad(): Promise<void> {
    this.watch.follow(true);

    this.watch.note(WebViewLinkWatchTests.FIRST);
    await this.elapseAsync();
    this.watch.end();
    await this.elapseAsync();
    this.watch.noteAgent();
    this.watch.notePerson(null);
    await this.elapseAsync();

    this.expect([null, WebViewLinkWatchTests.FIRST, null]);
  }

  @TestMethod
  public async tellsNothingOfAnAddressThatWasOnItsWayWhenTheWatchEnded(): Promise<void> {
    this.watch.follow(true);

    this.watch.note(WebViewLinkWatchTests.FIRST);
    this.watch.follow(false);
    await this.elapseAsync();
    this.watch.follow(true);
    await this.elapseAsync();

    this.expect([null, null]);
  }

  @TestMethod
  public async tellsTheLinkAgainOnlyOnceThePersonsPointerMovesOverItAndNothingOfAMoveWithoutALink(): Promise<void> {
    const places: string[] = [];
    const watch = new WebViewLinkWatch(t => places.push(JSON.stringify(t?.toJson(new WebViewPoint(10, 20)) ?? null)), (t, signal) => this.clock.waitAsync(t, signal));
    const moveAsync = (x: number, y: number): Promise<void> => {
      watch.notePerson(new WebViewPoint(x, y));
      return this.elapseAsync();
    };
    watch.follow(true);

    await moveAsync(5, 5);
    const withoutLink = places.length;
    watch.note(WebViewLinkWatchTests.FIRST);
    await this.elapseAsync();
    await moveAsync(5, 5);
    await moveAsync(15, 5);
    await moveAsync(15, 25);
    watch.notePerson(null);
    await this.elapseAsync();
    watch.noteAgent();
    watch.note(String.empty);
    await this.elapseAsync();
    await moveAsync(50, 50);

    const link = (x: number, y: number): string => JSON.stringify({ address: WebViewLinkWatchTests.FIRST, pointer: { x, y } });
    Assert.areEqual(1, withoutLink);
    Assert.areEqual(["null", link(-5, -15), link(5, -15), link(5, 5), "null"].join("|"), places.join("|"));
  }

  @TestMethod
  public async tellsNoLinkOfAFrameTheMouseLeftAlsoWhenThatFrameSaysNothingAndItsLinkAgainOnceTheMouseIsBack(): Promise<void> {
    const inFrame = (y: number): void => this.watch.noteMouse(new WebViewPoint(0, y));
    const inPage = (): void => {
      inFrame(0);
      this.watch.notePageMouse();
    };
    this.watch.follow(true);

    inPage();
    this.watch.note(WebViewLinkWatchTests.FIRST);
    await this.elapseAsync();
    inFrame(40);
    this.watch.notePerson(null);
    await this.elapseAsync();
    this.watch.note(WebViewLinkWatchTests.SECOND);
    await this.elapseAsync();
    inFrame(41);
    this.watch.notePerson(null);
    await this.elapseAsync();
    const inSameFrame = this.told.length;
    inFrame(300);
    this.watch.notePerson(null);
    await this.elapseAsync();
    inFrame(40);
    this.watch.notePerson(null);
    await this.elapseAsync();
    this.watch.note(String.empty);
    inPage();
    await this.elapseAsync();

    Assert.areEqual(4, inSameFrame);
    this.expect([null, WebViewLinkWatchTests.FIRST, null, WebViewLinkWatchTests.SECOND, null, WebViewLinkWatchTests.SECOND, WebViewLinkWatchTests.FIRST]);
  }

  @TestMethod
  public async forgetsAFramesLinkOnceAFrameShowsAnotherDocumentAndThePagesOnlyWithThePagesOwn(): Promise<void> {
    this.watch.follow(true);

    this.watch.note(WebViewLinkWatchTests.FIRST);
    this.watch.noteDocument(false);
    await this.elapseAsync();
    this.watch.noteMouse(new WebViewPoint(0, 40));
    this.watch.note(WebViewLinkWatchTests.SECOND);
    await this.elapseAsync();
    this.watch.noteDocument(false);
    await this.elapseAsync();
    this.watch.notePageMouse();
    await this.elapseAsync();
    this.watch.noteDocument(true);
    await this.elapseAsync();

    this.expect([null, WebViewLinkWatchTests.FIRST, WebViewLinkWatchTests.SECOND, null, WebViewLinkWatchTests.FIRST, null]);
  }

  @TestMethod
  public async cutsAnAddressOfMoreThan4096CharactersInItsMiddle(): Promise<void> {
    const whole = `https://example.com/${"a".repeat(4076)}`;
    this.watch.follow(true);

    this.watch.note(whole);
    await this.elapseAsync();
    this.watch.note(`https://example.com/${"a".repeat(5000)}/end`);
    await this.elapseAsync();
    const cut = String(this.told[2]);

    Assert.areEqual(whole, String(this.told[1]));
    Assert.areEqual(4096, cut.length);
    Assert.isTrue(cut.startsWith("https://example.com/a") && cut.endsWith("a/end") && cut.charAt(2047) === "\u2026");
  }

  private async elapseAsync(): Promise<void> {
    this.clock.advance(16);
    await yieldTurn();
  }

  private expect(told: readonly (string | null)[]): void {
    Assert.areEqual(JSON.stringify(told), JSON.stringify(this.told));
  }
}
