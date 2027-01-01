/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { WebViewPermission, WebViewPermissionSetting, WebViewSitePermission } from "@noldova/desktop.protocol";

import { WebViewPermissionBook } from "../../src/services/web-view-permission-book.js";
import { WebViewSoundBook } from "../../src/services/web-view-sound-book.js";
import { WebViewSoundLearning } from "../../src/services/web-view-sound-learning.js";
import { WebViewSoundRule } from "../../src/services/web-view-sound-rule.js";
import { WebViewSound } from "../../src/services/web-view-sound.js";
import { WebViewUsedHosts } from "../../src/services/web-view-used-hosts.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";

class SoundHarness {
  public static readonly KNOWN: string = "https://known.example/watch";
  public static readonly OTHER: string = "https://other.example/";

  public readonly permissions: WebViewPermissionBook = new WebViewPermissionBook(null, "browser", () => undefined, () => Promise.resolve());
  public readonly contents: FakeWebViewContents = new FakeWebViewContents(1);
  public readonly sound: WebViewSound;

  public constructor(learning: WebViewSoundLearning | null = null) {
    this.sound = new WebViewSound(new WebViewUsedHosts(), new WebViewSoundRule(this.permissions, new WebViewSoundBook(null, "browser", () => undefined)), learning);
    this.set(SoundHarness.KNOWN, WebViewPermissionSetting.Allow);
  }

  public set(address: string, setting: WebViewPermissionSetting): void {
    void this.permissions.setAsync([new WebViewSitePermission(new URL(address).origin, WebViewPermission.Autoplay, setting)]);
  }

  public open(address: string, isFree: boolean = true): void {
    if (isFree)
      this.sound.decideStart(SoundHarness.KNOWN);
    this.sound.noteDocument(this.contents, address);
  }

  public start(address: string): void {
    this.contents.loading = true;
    this.sound.noteStart(address);
  }

  public commit(address: string): void {
    this.contents.loading = false;
    this.sound.noteDocument(this.contents, address);
  }

  public rest(isLoading: boolean): void {
    this.contents.loading = isLoading;
    this.sound.noteRest();
  }
}

@TestClass
export class WebViewSoundTests {
  @TestMethod
  @TestData("https://known.example/", true)
  @TestData("https://other.example/", false)
  @TestData("about:blank", false)
  @TestData("", false)
  @TestData(null, false)
  public startsFreeOnlyAtASiteWhoseSoundMayStartByItself(address: string | null, isFree: boolean): void {
    Assert.areEqual(isFree, new SoundHarness().sound.decideStart(address));
  }

  @TestMethod
  public startsNoneFreeWithoutARule(): void {
    Assert.isFalse(new WebViewSound(new WebViewUsedHosts()).decideStart(SoundHarness.KNOWN));
  }

  @TestMethod
  @TestData(false, SoundHarness.KNOWN, true)
  @TestData(false, SoundHarness.OTHER, false)
  @TestData(true, SoundHarness.KNOWN, false)
  public needsANewStartOnlyInContentsThatDidNotStartFreeForASiteWhoseSoundMayStart(isFree: boolean, address: string, isNeeded: boolean): void {
    const harness = new SoundHarness();
    harness.open("about:blank", isFree);

    Assert.areEqual(isNeeded, harness.sound.needsNewStart(address));
  }

  @TestMethod
  public needsNoNewStartWithoutARule(): void {
    Assert.isFalse(new WebViewSound(new WebViewUsedHosts()).needsNewStart(SoundHarness.KNOWN));
  }

  @TestMethod
  @TestData(true, false)
  @TestData(false, true)
  public hearsAKnownSiteBeforeAPressOnlyInContentsThatStartedFree(isFree: boolean, isMuted: boolean): void {
    const harness = new SoundHarness();

    harness.open(SoundHarness.KNOWN, isFree);

    Assert.areEqual(isMuted, harness.contents.isMuted);
  }

  @TestMethod
  public hearsAPressedPageWithoutASiteAndNotTheNextOne(): void {
    const harness = new SoundHarness();
    harness.open("file:///a.html");
    const before = harness.contents.isMuted;

    harness.sound.noteUse("file:///a.html");
    const pressed = harness.contents.isMuted;
    harness.commit("file:///b.html");

    Assert.areEqual("true,false,true", [before, pressed, harness.contents.isMuted].join(","));
  }

  @TestMethod
  public givesTheFreeStartToOneContentsOnly(): void {
    const harness = new SoundHarness();
    harness.open(SoundHarness.KNOWN);
    const next = new FakeWebViewContents(2);

    harness.sound.noteDocument(next, SoundHarness.KNOWN);

    Assert.areEqual("false,true", [harness.contents.isMuted, next.isMuted].join(","));
  }

  @TestMethod
  public mutesAsTheWayToAnotherSiteStartsAndKeepsItSilentThereUntilThePress(): void {
    const harness = new SoundHarness();
    harness.open(SoundHarness.KNOWN);

    harness.start(SoundHarness.OTHER);
    const started = harness.contents.isMuted;
    harness.commit(SoundHarness.OTHER);
    const shown = harness.contents.isMuted;
    harness.sound.noteUse(SoundHarness.OTHER);

    Assert.areEqual("true,true,false", [started, shown, harness.contents.isMuted].join(","));
  }

  @TestMethod
  public mutesAtARedirectToAnotherSiteAndNotOnTheWayToItsOwn(): void {
    const harness = new SoundHarness();
    harness.open(SoundHarness.KNOWN);

    harness.start("https://known.example/next");
    const own = harness.contents.isMuted;
    harness.start(SoundHarness.OTHER);

    Assert.areEqual("false,true", [own, harness.contents.isMuted].join(","));
  }

  @TestMethod
  public staysSilentOnTheWayFromASilentSiteToAKnownOneUntilItShows(): void {
    const harness = new SoundHarness();
    harness.open(SoundHarness.OTHER);

    harness.start(SoundHarness.KNOWN);
    const started = harness.contents.isMuted;
    harness.commit(SoundHarness.KNOWN);

    Assert.areEqual("true,false", [started, harness.contents.isMuted].join(","));
  }

  @TestMethod
  public liftsNoMuteOfTheNextPageForAPressOnTheOldOne(): void {
    const harness = new SoundHarness();
    harness.open(SoundHarness.KNOWN);

    harness.start(SoundHarness.OTHER);
    harness.sound.noteUse(SoundHarness.KNOWN);
    const pressed = harness.contents.isMuted;
    harness.commit(SoundHarness.OTHER);

    Assert.areEqual("true,true", [pressed, harness.contents.isMuted].join(","));
  }

  @TestMethod
  public bringsTheSoundBackOnceNothingLoadsAnyMoreAndNotForALateEndOfAnEarlierLoad(): void {
    const harness = new SoundHarness();
    harness.open(SoundHarness.KNOWN);

    harness.start(SoundHarness.OTHER);
    harness.start("https://third.example/");
    harness.rest(true);
    const late = harness.contents.isMuted;
    harness.rest(false);
    const ended = harness.contents.isMuted;
    harness.contents.setAudioMuted(true);
    harness.rest(false);

    Assert.areEqual("true,false,true", [late, ended, harness.contents.isMuted].join(","));
  }

  @TestMethod
  public staysSilentForAKnownSitesLoadThatReplacedASilentOneUntilItShows(): void {
    const harness = new SoundHarness();
    harness.open(SoundHarness.KNOWN);

    harness.start(SoundHarness.OTHER);
    harness.start("https://known.example/next");
    const started = harness.contents.isMuted;
    harness.commit("https://known.example/next");

    Assert.areEqual("true,false", [started, harness.contents.isMuted].join(","));
  }

  @TestMethod
  public staysSilentWhenAnEarlierLoadShowsWhileTheNextOneWaits(): void {
    const harness = new SoundHarness();
    harness.open(SoundHarness.KNOWN);

    harness.start("https://known.example/next");
    harness.start(SoundHarness.OTHER);
    harness.sound.noteDocument(harness.contents, "https://known.example/next");
    const late = harness.contents.isMuted;
    harness.rest(false);

    Assert.areEqual("true,false", [late, harness.contents.isMuted].join(","));
  }

  @TestMethod
  public liftsNoMuteForASettingWhileALoadWaits(): void {
    const harness = new SoundHarness();
    harness.open(SoundHarness.KNOWN);

    harness.start(SoundHarness.OTHER);
    harness.set(SoundHarness.OTHER, WebViewPermissionSetting.Allow);
    harness.sound.apply();
    const waiting = harness.contents.isMuted;
    harness.commit(SoundHarness.OTHER);

    Assert.areEqual("true,false", [waiting, harness.contents.isMuted].join(","));
  }

  @TestMethod
  public followsTheSitesSettingWhileItsPageShowsAndWhileItLoads(): void {
    const harness = new SoundHarness();
    harness.open(SoundHarness.KNOWN);
    harness.start("https://known.example/next");
    const allowed = harness.contents.isMuted;

    harness.set(SoundHarness.KNOWN, WebViewPermissionSetting.Block);
    harness.sound.apply();
    const blocked = harness.contents.isMuted;
    harness.commit("https://known.example/next");
    const shown = harness.contents.isMuted;
    harness.sound.noteUse("https://known.example/next");

    Assert.areEqual("false,true,true,false", [allowed, blocked, shown, harness.contents.isMuted].join(","));
  }

  @TestMethod
  public mutesNoStartedLoadInContentsThatDidntStartFree(): void {
    const harness = new SoundHarness();
    harness.open(SoundHarness.KNOWN, false);
    harness.sound.noteUse(SoundHarness.KNOWN);

    harness.start(SoundHarness.OTHER);

    Assert.isFalse(harness.contents.isMuted);
  }

  @TestMethod
  public countsOnlyTheSoundThatIsHeardTowardsLearning(): void {
    let time = 0;
    const waits: number[] = [];
    const learning = new WebViewSoundLearning(() => undefined, milliseconds => {
      waits.push(milliseconds);
      return new Promise(() => undefined);
    }, () => time);
    const harness = new SoundHarness(learning);
    harness.open(SoundHarness.KNOWN);
    harness.contents.isAudible = true;
    learning.start(SoundHarness.KNOWN);
    harness.sound.noteUse(SoundHarness.KNOWN);

    time += 2_000;
    harness.start(SoundHarness.OTHER);
    time += 60_000;
    harness.rest(false);
    time += 1_000;
    harness.contents.isAudible = false;
    harness.sound.apply();
    time += 60_000;
    harness.contents.isAudible = true;
    harness.sound.apply();

    Assert.areEqual("7000,5000,4000", waits.join(","));
  }

  @TestMethod
  public touchesNoContentsThatAreGoneOrWereNeverThere(): void {
    const harness = new SoundHarness();
    harness.sound.noteStart(SoundHarness.OTHER);
    harness.sound.noteRest();
    harness.open(SoundHarness.KNOWN);
    harness.contents.destroyed = true;

    harness.start(SoundHarness.OTHER);

    Assert.isFalse(harness.contents.isMuted);
  }
}
