/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { WebViewPermissionAnswer, WebViewPermissionSetting, WebViewSiteApp } from "@noldova/desktop.protocol";

import { WebViewApp } from "../../src/models/web-view-app.js";
import { WebViewAppLinkBook } from "../../src/services/web-view-app-link-book.js";
import { WebViewAppLinks } from "../../src/services/web-view-app-links.js";

class AppLinksHarness {
  public readonly told: string[] = [];
  public readonly opened: string[] = [];
  public readonly book: WebViewAppLinkBook = new WebViewAppLinkBook(null, "browser", () => undefined);
  public readonly links: WebViewAppLinks;
  public origin: string | null = "https://example.com";
  public app: string | null = "Example Meetings";
  public handler: string | null = "/Applications/Example Meetings.app";
  public isCurrent: boolean = true;
  public onFind: () => void = () => undefined;
  public isControlled: boolean = false;
  public canRemember: boolean = true;
  public isTaken: boolean = true;

  public constructor() {
    this.links = new WebViewAppLinks(this.book, {
      findAppAsync: () => {
        this.onFind();
        return Promise.resolve(Object.isNull(this.app) ? null : new WebViewApp(this.app, this.handler));
      },
      openAsync: t => {
        this.opened.push(t);
        return Promise.resolve(this.isTaken);
      }
    }, () => ({ origin: this.origin, isControlled: this.isControlled, canRemember: this.canRemember }), (reason, origin) => this.told.push(`refused ${reason} ${origin}`),
    (kind, details) => this.told.push(`${kind} ${JSON.stringify(details)}`));
  }

  public followAsync(address: string): Promise<boolean> {
    return this.links.followAsync(address, () => this.isCurrent);
  }

  public allowAsync(): Promise<boolean> {
    return this.book.setAsync(new WebViewSiteApp("https://example.com", "meetings", "Example Meetings", WebViewPermissionSetting.Allow), "/Applications/Example Meetings.app");
  }

  public get report(): string {
    return [...this.told, ...this.opened.map(t => `opened ${t}`)].join("|");
  }
}

@TestClass
export class WebViewAppLinksTests {
  private static readonly LINK: string = "meetings:join?room=42";

  private static readonly QUESTION: string = "AppLinkRequested {\"id\":\"1\",\"origin\":\"https://example.com\",\"scheme\":\"meetings\",\"app\":\"Example Meetings\",\"canRemember\":true}";

  @TestMethod
  @TestData("mailto:ada@example.com")
  @TestData("tel:+15550100")
  public async opensAMailOrAPhoneLinkAtOnce(address: string): Promise<void> {
    const harness = new AppLinksHarness();
    harness.canRemember = false;

    await harness.followAsync(address);

    Assert.areEqual(`opened ${address}`, harness.report);
  }

  @TestMethod
  @TestData(WebViewPermissionAnswer.Block, false, WebViewPermissionSetting.Block)
  @TestData(WebViewPermissionAnswer.AllowOnce, true, WebViewPermissionSetting.Ask)
  @TestData(WebViewPermissionAnswer.Allow, true, WebViewPermissionSetting.Allow)
  @TestData(WebViewPermissionAnswer.Dismiss, false, WebViewPermissionSetting.Ask)
  public async asksForAnotherAppAndDoesWhatThePersonAnswers(answer: WebViewPermissionAnswer, opens: boolean, kept: WebViewPermissionSetting): Promise<void> {
    const harness = new AppLinksHarness();

    await harness.followAsync(WebViewAppLinksTests.LINK);
    const before = harness.report;
    const isAnswered = await harness.links.answerAsync("1", answer);

    Assert.areEqual(WebViewAppLinksTests.QUESTION, before);
    Assert.isTrue(isAnswered);
    Assert.areEqual(opens ? WebViewAppLinksTests.LINK : "", harness.opened.join("|"));
    Assert.areEqual(kept, harness.book.find("https://example.com", "meetings", new WebViewApp("Example Meetings", "/Applications/Example Meetings.app")));
    Assert.isFalse(await harness.links.answerAsync("1", WebViewPermissionAnswer.Allow));
  }

  @TestMethod
  @TestData(WebViewPermissionSetting.Allow, "opened meetings:join?room=42")
  @TestData(WebViewPermissionSetting.Block, "")
  public async followsAKeptAnswerWithoutAQuestion(setting: WebViewPermissionSetting, expected: string): Promise<void> {
    const harness = new AppLinksHarness();
    await harness.book.setAsync(new WebViewSiteApp("https://example.com", "meetings", "Example Meetings", setting), harness.handler);

    await harness.followAsync(WebViewAppLinksTests.LINK);

    Assert.areEqual(expected, harness.report);
  }

  @TestMethod
  public async asksAgainWhereAnAnswerCannotBeKeptAndKeepsNone(): Promise<void> {
    const harness = new AppLinksHarness();
    await harness.allowAsync();
    await harness.book.clearAsync();
    harness.canRemember = false;

    await harness.followAsync(WebViewAppLinksTests.LINK);
    await harness.links.answerAsync("1", WebViewPermissionAnswer.Allow);

    Assert.areEqual(`${WebViewAppLinksTests.QUESTION.replace("true", "false")}|opened ${WebViewAppLinksTests.LINK}`, harness.report);
    Assert.areEqual(0, harness.book.all.length);
  }

  @TestMethod
  public async opensNothingByAKeptAnswerWhereAnAgentTouchedThePage(): Promise<void> {
    const harness = new AppLinksHarness();
    await harness.allowAsync();
    harness.canRemember = false;

    await harness.followAsync(WebViewAppLinksTests.LINK);

    Assert.areEqual(WebViewAppLinksTests.QUESTION.replace("true", "false"), harness.report);
  }

  @TestMethod
  @TestData("https://example.com", true, "meetings:join")
  @TestData("https://example.com", true, "mailto:ada@example.com")
  @TestData(null, false, "meetings:join")
  @TestData("null", false, "mailto:ada@example.com")
  @TestData("https://example.com", false, "file:///etc/hosts")
  public async doesNothingForAnAgentAPageWithoutASiteOrARefusedAddress(origin: string | null, isControlled: boolean, address: string): Promise<void> {
    const harness = new AppLinksHarness();
    harness.origin = origin;
    harness.isControlled = isControlled;

    await harness.followAsync(address);

    Assert.areEqual("", harness.report);
  }

  @TestMethod
  public async saysThatNoAppOpensTheLink(): Promise<void> {
    const harness = new AppLinksHarness();
    harness.app = null;
    await harness.followAsync(WebViewAppLinksTests.LINK);
    harness.app = "Example Mail";
    harness.isTaken = false;
    await harness.followAsync("mailto:ada@example.com");

    Assert.areEqual("refused appMissing https://example.com|refused appMissing https://example.com|opened mailto:ada@example.com", harness.report);
  }

  @TestMethod
  public async endsItsQuestionWithThePageOrWithTheNextLink(): Promise<void> {
    const harness = new AppLinksHarness();
    await harness.followAsync(WebViewAppLinksTests.LINK);
    await harness.followAsync(WebViewAppLinksTests.LINK);
    const first = await harness.links.answerAsync("1", WebViewPermissionAnswer.Allow);
    harness.links.leave();
    harness.links.leave();
    const second = await harness.links.answerAsync("2", WebViewPermissionAnswer.Allow);

    Assert.areEqual([WebViewAppLinksTests.QUESTION, "AppLinkSettled {\"id\":\"1\"}", WebViewAppLinksTests.QUESTION.replace("\"1\"", "\"2\""), "AppLinkSettled {\"id\":\"2\"}"].join("|"), harness.report);
    Assert.isFalse(first || second);
  }

  @TestMethod
  @TestData(WebViewPermissionAnswer.Allow, "Another App", "/Applications/Example Meetings.app")
  @TestData(WebViewPermissionAnswer.Allow, "Example Meetings", "/tmp/Example Meetings.app")
  @TestData(WebViewPermissionAnswer.AllowOnce, "Example Meetings", "/tmp/Example Meetings.app")
  @TestData(WebViewPermissionAnswer.AllowOnce, "Example Meetings", null)
  public async asksAgainWhenTheSystemOpensAnotherAppByTheTimeOfTheAnswer(answer: WebViewPermissionAnswer, app: string, handler: string | null): Promise<void> {
    const harness = new AppLinksHarness();
    await harness.followAsync(WebViewAppLinksTests.LINK);
    harness.app = app;
    harness.handler = handler;

    const isAnswered = await harness.links.answerAsync("1", answer);

    Assert.isTrue(isAnswered);
    Assert.areEqual(0, harness.opened.length + harness.book.all.length);
    Assert.areEqual(`${WebViewAppLinksTests.QUESTION}|${WebViewAppLinksTests.QUESTION.replace("\"1\"", "\"2\"").replace("Example Meetings", app).replace("true", String(!Object.isNull(handler)))}`, harness.report);
  }

  @TestMethod
  public async opensNothingWhenTheLinkWouldComeBackToThisAppByTheTimeOfTheAnswer(): Promise<void> {
    const harness = new AppLinksHarness();
    await harness.followAsync(WebViewAppLinksTests.LINK);
    harness.app = null;

    await harness.links.answerAsync("1", WebViewPermissionAnswer.Allow);

    Assert.areEqual(`${WebViewAppLinksTests.QUESTION}|refused appMissing https://example.com`, harness.report);
    Assert.areEqual(0, harness.book.all.length);
  }

  @TestMethod
  public async opensNothingWhenThePageLeavesWhileTheAnswerIsChecked(): Promise<void> {
    const harness = new AppLinksHarness();
    await harness.followAsync(WebViewAppLinksTests.LINK);
    harness.onFind = () => harness.links.leave();

    await harness.links.answerAsync("1", WebViewPermissionAnswer.Allow);

    Assert.areEqual(WebViewAppLinksTests.QUESTION, harness.report);
    Assert.areEqual(0, harness.book.all.length);
  }

  @TestMethod
  @TestData("meetings:join?room=42")
  @TestData("mailto:ada@example.com")
  public async opensAndAsksNothingOnceThePressNoLongerCounts(address: string): Promise<void> {
    const harness = new AppLinksHarness();
    await harness.allowAsync();
    harness.onFind = () => harness.isCurrent = false;

    const isFollowed = await harness.followAsync(address);

    Assert.isFalse(isFollowed);
    Assert.areEqual("", harness.report);
  }

  @TestMethod
  public async offersToRememberNoAppTheSystemDoesNotTellFromOthers(): Promise<void> {
    const harness = new AppLinksHarness();
    harness.handler = null;

    await harness.followAsync(WebViewAppLinksTests.LINK);
    await harness.links.answerAsync("1", WebViewPermissionAnswer.Allow);

    Assert.areEqual(`${WebViewAppLinksTests.QUESTION.replace("true", "false")}|opened ${WebViewAppLinksTests.LINK}`, harness.report);
    Assert.areEqual(0, harness.book.all.length);
  }
}
