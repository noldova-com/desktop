/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { WebViewApp } from "../../src/models/web-view-app.js";
import { WebViewLinkPress } from "../../src/models/web-view-link-press.js";
import { WebViewAppLinks } from "../../src/services/web-view-app-links.js";
import { WebViewPressProof } from "../../src/services/web-view-press-proof.js";

class AppLinksHarness {
  public readonly told: string[] = [];
  public readonly links: WebViewAppLinks;
  public app: string | null = "Example Meetings";
  public path: string = "/Applications/Example Meetings.app";
  public isSamePress: boolean | null = true;
  public needsLink: boolean = false;
  public isRecent: boolean = true;
  public isLast: boolean = true;
  public isTaken: boolean = true;
  public onFind: () => void = () => undefined;

  public constructor() {
    this.links = new WebViewAppLinks({
      findAppAsync: () => {
        this.onFind();
        return Promise.resolve(Object.isNull(this.app) ? null : new WebViewApp(this.app, this.path));
      },
      openAsync: t => {
        this.told.push(`opened ${t}`);
        return Promise.resolve(this.isTaken);
      }
    }, (reason, origin) => this.told.push(`refused ${reason} ${origin}`), (kind, details) => this.told.push(`${kind} ${JSON.stringify(details)}`));
  }

  public get report(): string {
    return this.told.join("|");
  }

  public followAsync(address: string): Promise<boolean> {
    return this.links.followAsync(address, "https://example.com", new WebViewPressProof(new WebViewLinkPress(1, 1), this.needsLink, () => Promise.resolve(this.isSamePress), () => this.isRecent, () => this.isLast));
  }

  public change(way: string): void {
    if (way === "the end of the link")
      this.links.leave();
    if (way === "another link")
      void this.followAsync("other:open");
  }
}

@TestClass
export class WebViewAppLinksTests {
  private static readonly LINK: string = "meetings:join?room=42";

  private static readonly MAIL: string = "mailto:ada@example.com";

  @TestMethod
  @TestData("mailto:ada@example.com")
  @TestData("tel:+15550100")
  public async opensAMailOrAPhoneLinkAtOnceWhenThePersonPressedThatLink(address: string): Promise<void> {
    const harness = new AppLinksHarness();

    Assert.isTrue(await harness.followAsync(address));

    Assert.areEqual(`opened ${address}`, harness.report);
  }

  @TestMethod
  @TestData(null, true, false)
  @TestData(false, true, false)
  @TestData(false, true, true)
  @TestData(true, false, false)
  public async asksForAMailLinkWhenThePersonPressedSomethingElseOrPressedAgain(isSamePress: boolean | null, isLast: boolean, needsLink: boolean): Promise<void> {
    const harness = new AppLinksHarness();
    harness.isSamePress = isSamePress;
    harness.needsLink = needsLink;
    harness.isLast = isLast;

    await harness.followAsync(WebViewAppLinksTests.MAIL);

    Assert.areEqual(WebViewAppLinksTests.question("1", "mailto"), harness.report);
  }

  @TestMethod
  public async asksForAMailLinkWhenAnotherPressCameWhileItsAppWasLookedUp(): Promise<void> {
    const harness = new AppLinksHarness();
    harness.onFind = () => harness.isLast = false;

    await harness.followAsync(WebViewAppLinksTests.MAIL);

    Assert.areEqual(WebViewAppLinksTests.question("1", "mailto"), harness.report);
  }

  @TestMethod
  public async asksEachTimeForAnotherAppAndOpensItOnceWhenThePersonSaysSo(): Promise<void> {
    const harness = new AppLinksHarness();

    await harness.followAsync(WebViewAppLinksTests.LINK);
    const isOpened = await harness.links.answerAsync("1", true);
    const isOpenedAgain = await harness.links.answerAsync("1", true);
    await harness.followAsync(WebViewAppLinksTests.LINK);
    const isCancelled = await harness.links.answerAsync("2", false);
    const isLate = await harness.links.answerAsync("2", true);

    Assert.areEqual("true,false,true,false", [isOpened, isOpenedAgain, isCancelled, isLate].join(","));
    Assert.areEqual([WebViewAppLinksTests.question("1"), `opened ${WebViewAppLinksTests.LINK}`, WebViewAppLinksTests.question("2")].join("|"), harness.report);
  }

  @TestMethod
  public async saysThatNoAppOpensTheLink(): Promise<void> {
    const harness = new AppLinksHarness();
    harness.app = null;
    await harness.followAsync(WebViewAppLinksTests.LINK);
    harness.app = "Example Mail";
    harness.isTaken = false;
    await harness.followAsync(WebViewAppLinksTests.MAIL);

    Assert.areEqual(`refused appMissing https://example.com|opened ${WebViewAppLinksTests.MAIL}|refused appMissing https://example.com`, harness.report);
  }

  @TestMethod
  public async followsNoLinkThatNeedsAPressOnItWithoutOne(): Promise<void> {
    const harness = new AppLinksHarness();
    harness.isSamePress = null;
    harness.needsLink = true;

    Assert.isFalse(await harness.followAsync(WebViewAppLinksTests.MAIL));

    Assert.areEqual("", harness.report);
  }

  @TestMethod
  public async endsItsQuestionWithThePageOrWithTheNextLink(): Promise<void> {
    const harness = new AppLinksHarness();
    await harness.followAsync(WebViewAppLinksTests.LINK);
    await harness.followAsync(WebViewAppLinksTests.LINK);
    const isFirstOpened = await harness.links.answerAsync("1", true);
    harness.links.leave();
    harness.links.leave();
    const isSecondOpened = await harness.links.answerAsync("2", true);

    Assert.isFalse(isFirstOpened || isSecondOpened);
    Assert.areEqual([WebViewAppLinksTests.question("1"), "AppLinkSettled {\"id\":\"1\"}", WebViewAppLinksTests.question("2"), "AppLinkSettled {\"id\":\"2\"}"].join("|"), harness.report);
  }

  @TestMethod
  @TestData("Another App", "/Applications/Example Meetings.app")
  @TestData("Example Meetings", "/tmp/Example Meetings.app")
  @TestData("Example Meetings", "")
  public async asksAnewWhenTheSystemOpensAnotherAppByTheTimeOfTheAnswer(app: string, path: string): Promise<void> {
    const harness = new AppLinksHarness();
    await harness.followAsync(WebViewAppLinksTests.LINK);
    harness.app = app;
    harness.path = path;

    Assert.isTrue(await harness.links.answerAsync("1", true));
    Assert.areEqual(`${WebViewAppLinksTests.question("1")}|${WebViewAppLinksTests.question("2", "meetings", app)}`, harness.report);
    Assert.isTrue(await harness.links.answerAsync("2", true));
    Assert.isTrue(harness.report.endsWith(`|opened ${WebViewAppLinksTests.LINK}`), harness.report);
  }

  @TestMethod
  public async opensNothingWhenNoAppIsLeftByTheTimeOfTheAnswer(): Promise<void> {
    const harness = new AppLinksHarness();
    await harness.followAsync(WebViewAppLinksTests.LINK);
    harness.app = null;

    await harness.links.answerAsync("1", true);

    Assert.areEqual(`${WebViewAppLinksTests.question("1")}|refused appMissing https://example.com`, harness.report);
  }

  @TestMethod
  @TestData("the end of the link", "meetings:join?room=42")
  @TestData("the end of the link", "mailto:ada@example.com")
  @TestData("another link", "meetings:join?room=42")
  @TestData("another link", "mailto:ada@example.com")
  public async opensAndAsksNothingForALinkThatEndedWhileItsAppWasLookedUp(way: string, address: string): Promise<void> {
    const harness = new AppLinksHarness();
    harness.onFind = () => {
      harness.onFind = () => undefined;
      harness.change(way);
    };

    const isFollowed = await harness.followAsync(address);

    Assert.isFalse(isFollowed);
    Assert.isFalse(harness.report.includes(address.split(":", 1).join("")), harness.report);
  }

  @TestMethod
  @TestData("the end of the link")
  @TestData("another link")
  public async opensNothingForAnAnswerWhoseLinkEndedWhileItsAppWasLookedUp(way: string): Promise<void> {
    const harness = new AppLinksHarness();
    await harness.followAsync(WebViewAppLinksTests.LINK);
    harness.onFind = () => {
      harness.onFind = () => undefined;
      harness.change(way);
    };

    await harness.links.answerAsync("1", true);

    Assert.isFalse(harness.report.includes("opened"), harness.report);
    Assert.isFalse(harness.report.includes("AppLinkSettled"), harness.report);
  }

  @TestMethod
  public async takesNoAnswerOnceThePageIsNoLongerTheOneThatAsked(): Promise<void> {
    const harness = new AppLinksHarness();
    await harness.followAsync(WebViewAppLinksTests.LINK);
    harness.links.leave();

    Assert.isFalse(await harness.links.answerAsync("1", true));
    Assert.isFalse(await harness.links.answerAsync("1", true));

    Assert.areEqual(`${WebViewAppLinksTests.question("1")}|AppLinkSettled {"id":"1"}`, harness.report);
  }

  @TestMethod
  @TestData("mailto:ada@example.com")
  @TestData("meetings:join?room=42")
  public async opensAndAsksNothingWhenThePressGotOldWhileTheAppWasLookedUp(address: string): Promise<void> {
    const harness = new AppLinksHarness();
    harness.onFind = () => harness.isRecent = false;

    Assert.isFalse(await harness.followAsync(address));

    Assert.areEqual(String.empty, harness.report);
  }

  @TestMethod
  public async letsThePersonAnswerLongAfterThePress(): Promise<void> {
    const harness = new AppLinksHarness();
    await harness.followAsync(WebViewAppLinksTests.LINK);
    harness.isRecent = false;

    Assert.isTrue(await harness.links.answerAsync("1", true));

    Assert.areEqual(`${WebViewAppLinksTests.question("1")}|opened ${WebViewAppLinksTests.LINK}`, harness.report);
  }

  private static question(id: string, scheme: string = "meetings", app: string = "Example Meetings"): string {
    return `AppLinkRequested ${JSON.stringify({ id, origin: "https://example.com", scheme, app })}`;
  }
}
