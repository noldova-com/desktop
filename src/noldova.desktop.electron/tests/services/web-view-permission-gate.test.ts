/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { WebViewPermission, WebViewPermissionAnswer, WebViewPermissionSetting, WebViewSitePermission } from "@noldova/desktop.protocol";

import type { IWebViewPermissionRequest } from "../../src/interfaces/i-web-view-permission-request.js";
import { WebViewHistory } from "../../src/models/web-view-history.js";
import { WebViewNavigationPolicy } from "../../src/models/web-view-navigation-policy.js";
import { WebViewAskedLoad } from "../../src/services/web-view-asked-load.js";
import { WebViewPermissionBook } from "../../src/services/web-view-permission-book.js";
import { WebViewPermissionGate } from "../../src/services/web-view-permission-gate.js";
import { Condition } from "../fixtures/condition.fixture.js";
import { FakeWebView } from "../fixtures/fake-web-view.fixture.js";

class GateHarness {
  public static readonly SITE: string = "https://example.com";
  public static readonly PAGE: IWebViewPermissionRequest = { requestingUrl: "https://example.com/call?room=1#now", isMainFrame: true };

  public readonly told: string[] = [];
  public readonly systemAsks: string[] = [];
  public readonly book: WebViewPermissionBook = new WebViewPermissionBook(null, "browser", () => undefined, () => Promise.resolve());
  public readonly gate: WebViewPermissionGate;
  public origin: string | null = GateHarness.SITE;
  public isControlled: boolean = false;
  public hasPopUp: boolean = false;
  public isPressed: boolean = true;
  public presses: number = 1;
  public relays: number = 0;
  public wasPressedAsync: () => Promise<boolean> = () => Promise.resolve(true);
  public focusAsync: () => Promise<void> = () => Promise.resolve();
  public answerSystemAsync: () => Promise<boolean> = () => Promise.resolve(true);

  public constructor(declared: readonly WebViewPermission[] = Object.values(WebViewPermission)) {
    this.gate = new WebViewPermissionGate(declared, this.book, () => this, () => this.wasPressedAsync(), t => {
      this.systemAsks.push(t);
      return this.answerSystemAsync();
    }, t => this.told.push(`refused ${t}`), (kind, details) => this.told.push(`${kind} ${JSON.stringify(details)}`), () => this.focusAsync());
  }

  public askAsync(permissions: readonly WebViewPermission[] = [WebViewPermission.Camera], request: IWebViewPermissionRequest = GateHarness.PAGE): Promise<boolean> {
    return this.gate.requestAsync(permissions, request);
  }

  public allows(permissions: readonly WebViewPermission[] = [WebViewPermission.Camera], request: IWebViewPermissionRequest = GateHarness.PAGE): boolean {
    return this.gate.allows(permissions, request);
  }

  public waitForQuestionAsync(count: number = 1): Promise<void> {
    return Condition.waitAsync(() => this.told.filter(t => t.startsWith("PermissionRequested")).length === count);
  }

  public take(): void {
    this.isControlled = true;
    this.gate.noteControl();
  }

  public load(address: string, controls: number | null = this.gate.controlCount, shown: string = address, index: number = 0, last: number = index): void {
    this.gate.expect(new WebViewAskedLoad(new FakeWebView(7, 3, "persist:browser.workspace-1").contents, address, new WebViewNavigationPolicy([]), 1), controls);
    this.show(shown, index, last);
  }

  public show(address: string, index: number = 0, last: number = index): void {
    this.gate.noteDocument(address, () => new WebViewHistory(Array.from({ length: last + 1 }, () => ({ url: address, title: String.empty })), index));
  }

  public change(way: string, permission: WebViewPermission): void {
    if (way === "clear")
      void this.book.clearAsync(GateHarness.SITE);
    else
      this.choose(permission, way === "Ask" ? WebViewPermissionSetting.Ask : WebViewPermissionSetting.Block);
    this.gate.takeBack(GateHarness.SITE, way === "clear" ? Object.values(WebViewPermission) : [permission]);
  }

  public choose(permission: WebViewPermission, setting: WebViewPermissionSetting): void {
    void this.book.setAsync([new WebViewSitePermission(GateHarness.SITE, permission, setting)]);
  }
}

@TestClass
export class WebViewPermissionGateTests {
  private static readonly CALL: readonly WebViewPermission[] = [WebViewPermission.Camera, WebViewPermission.Microphone];
  private static readonly READ: readonly WebViewPermission[] = [WebViewPermission.ClipboardRead];

  @TestMethod
  public async asksForBothTogetherAndRemembersTheAllowance(): Promise<void> {
    const harness = new GateHarness();
    const before = harness.allows(WebViewPermissionGateTests.CALL);

    const asked = harness.askAsync(WebViewPermissionGateTests.CALL);
    await harness.waitForQuestionAsync();
    const during = harness.allows(WebViewPermissionGateTests.CALL);
    const isTaken = harness.gate.answer("1", WebViewPermissionAnswer.Allow);
    const isTakenAgain = harness.gate.answer("1", WebViewPermissionAnswer.Block);

    Assert.isTrue(await asked);
    Assert.areEqual("false,false,true,false,true", [before, during, isTaken, isTakenAgain, harness.allows(WebViewPermissionGateTests.CALL)].join(","));
    Assert.isTrue(await harness.askAsync());
    Assert.areEqual("PermissionRequested {\"id\":\"1\",\"origin\":\"https://example.com\",\"permissions\":[\"Camera\",\"Microphone\"],\"fromPress\":true,\"canRemember\":true}|PermissionUsed {\"origin\":\"https://example.com\",\"permissions\":[\"Camera\"]}", harness.told.join("|"));
    Assert.areEqual("Camera,Microphone,Camera", harness.systemAsks.join(","));
    Assert.areEqual(2, harness.book.all.length);
  }

  @TestMethod
  public async asksOnlyForWhatIsNotAllowedYetAndRefusesBothWhenOneIsBlocked(): Promise<void> {
    const harness = new GateHarness();
    harness.isPressed = false;
    harness.choose(WebViewPermission.Camera, WebViewPermissionSetting.Allow);

    const asked = harness.askAsync(WebViewPermissionGateTests.CALL);
    await harness.waitForQuestionAsync();
    harness.gate.answer("1", WebViewPermissionAnswer.Block);

    Assert.isFalse(await asked);
    Assert.isFalse(await harness.askAsync(WebViewPermissionGateTests.CALL));
    Assert.isTrue(await harness.askAsync());
    Assert.areEqual("PermissionRequested {\"id\":\"1\",\"origin\":\"https://example.com\",\"permissions\":[\"Microphone\"],\"fromPress\":false,\"canRemember\":true}|PermissionUsed {\"origin\":\"https://example.com\",\"permissions\":[\"Camera\"]}", harness.told.join("|"));
  }

  @TestMethod
  public async allowsOnceUntilThePageLeavesTheSite(): Promise<void> {
    const harness = new GateHarness();
    const asked = harness.askAsync();
    await harness.waitForQuestionAsync();
    harness.gate.answer("1", WebViewPermissionAnswer.AllowOnce);

    Assert.isTrue(await asked);
    harness.show("https://example.com/next");
    Assert.isTrue(harness.allows());
    Assert.isFalse(harness.allows([WebViewPermission.Microphone]));
    Assert.isFalse(harness.allows([WebViewPermission.Camera], { requestingUrl: "https://example.net/", isMainFrame: true }));
    harness.choose(WebViewPermission.Camera, WebViewPermissionSetting.Block);
    Assert.isFalse(harness.allows());
    harness.choose(WebViewPermission.Camera, WebViewPermissionSetting.Ask);
    harness.show("https://example.net/");
    harness.show("https://example.com/");
    Assert.isFalse(harness.allows());
    Assert.areEqual(0, harness.book.all.length);
  }

  @TestMethod
  public async asksAgainAfterADismissalOnlyOnceThePersonPressedAgain(): Promise<void> {
    const harness = new GateHarness();
    const asked = harness.askAsync();
    await harness.waitForQuestionAsync();
    harness.gate.answer("1", WebViewPermissionAnswer.Dismiss);

    Assert.isFalse(await asked);
    harness.show("https://example.com/again");
    Assert.isFalse(await harness.askAsync());
    harness.presses += 1;
    const next = harness.askAsync();
    await harness.waitForQuestionAsync(2);
    harness.gate.answer("2", WebViewPermissionAnswer.AllowOnce);

    Assert.isTrue(await next);
    Assert.isFalse(harness.told.some(t => t.startsWith("refused")));
  }

  @TestMethod
  public async joinsTheSameRequestToTheQuestionThatWaits(): Promise<void> {
    const harness = new GateHarness();
    const both = [harness.askAsync(), harness.askAsync()];
    const other = harness.askAsync([WebViewPermission.Microphone]);
    await harness.waitForQuestionAsync(2);
    harness.gate.answer("1", WebViewPermissionAnswer.Allow);
    harness.gate.answer("2", WebViewPermissionAnswer.Dismiss);

    Assert.areEqual("true,true", (await Promise.all(both)).join(","));
    Assert.isFalse(await other);
    Assert.areEqual(2, harness.told.length);
  }

  @TestMethod
  public async refusesWhatTheModuleDoesNotDeclareAnotherFrameAndAPageWithoutASite(): Promise<void> {
    const harness = new GateHarness([WebViewPermission.Camera]);
    harness.choose(WebViewPermission.Camera, WebViewPermissionSetting.Allow);
    harness.choose(WebViewPermission.Microphone, WebViewPermissionSetting.Allow);
    const frame: IWebViewPermissionRequest = { requestingUrl: "https://example.com/frame", isMainFrame: false };
    const data: IWebViewPermissionRequest = { requestingUrl: "data:text/html,a", isMainFrame: true };
    const nothing: IWebViewPermissionRequest = { requestingUrl: "", isMainFrame: true };

    const answers = [await harness.askAsync([WebViewPermission.Microphone]), await harness.askAsync([WebViewPermission.Camera], frame), await harness.askAsync([WebViewPermission.Camera], data),
      await harness.askAsync([WebViewPermission.Camera], nothing), harness.allows([]), harness.allows([WebViewPermission.Microphone]), harness.allows([WebViewPermission.Camera], frame)];

    Assert.isFalse(answers.includes(true));
    Assert.areEqual("refused permission|refused permission|refused permission|refused permission", harness.told.join("|"));
  }

  @TestMethod
  public async refusesEveryRequestWhileAnAgentControlsTheView(): Promise<void> {
    const harness = new GateHarness();
    harness.choose(WebViewPermission.Camera, WebViewPermissionSetting.Allow);
    harness.choose(WebViewPermission.Microphone, WebViewPermissionSetting.Block);
    harness.take();

    const during = [harness.allows(), await harness.askAsync(), await harness.askAsync([WebViewPermission.Microphone]), await harness.askAsync(WebViewPermissionGateTests.READ)];

    Assert.areEqual("false,false,false,false", during.join(","));
    Assert.areEqual("refused permission|refused permission|refused permission", harness.told.join("|"));
  }

  @TestMethod
  public async countsNoEarlierOrKeptAnswerInAPageAnAgentHasControlledUntilThePersonsOwnLoad(): Promise<void> {
    const harness = new GateHarness();
    harness.choose(WebViewPermission.Camera, WebViewPermissionSetting.Allow);
    harness.take();
    harness.isControlled = false;

    const isAllowed = harness.allows();
    const answers: boolean[] = [];
    for (const [index, answer] of [WebViewPermissionAnswer.AllowOnce, WebViewPermissionAnswer.Allow].entries()) {
      const asked = harness.askAsync([WebViewPermission.Camera, WebViewPermission.Microphone]);
      await harness.waitForQuestionAsync(index + 1);
      harness.gate.answer(String(index + 1), answer);
      answers.push(await asked);
    }
    const isKept = harness.book.find(GateHarness.SITE, WebViewPermission.Microphone);
    harness.load("https://example.com/next");

    Assert.areEqual("false,true,true,Ask,true,false", [isAllowed, ...answers, isKept, harness.allows(), harness.allows([WebViewPermission.Microphone])].join(","));
    Assert.isTrue(harness.told.filter(t => t.startsWith("PermissionRequested")).every(t => t.endsWith("\"canRemember\":false}")));
  }

  @TestMethod
  public countsAnEarlierAnswerAgainOnlyInThePageThePersonAskedFor(): void {
    const harness = new GateHarness();
    const counts: boolean[] = [];
    const note = (): void => void counts.push(harness.allows());
    harness.choose(WebViewPermission.Camera, WebViewPermissionSetting.Allow);
    harness.take();
    harness.isControlled = false;

    harness.show("https://example.com/next");
    note();
    harness.load("https://example.com/next", null);
    note();
    harness.load("https://example.com/next", harness.gate.controlCount - 1);
    note();
    harness.hasPopUp = true;
    harness.load("https://example.com/next");
    note();
    harness.hasPopUp = false;
    harness.show("https://example.com/next");
    note();
    harness.load("https://example.com/next", harness.gate.controlCount, "https://example.com/other");
    note();
    harness.show("https://example.com/next");
    note();

    Assert.areEqual("false,false,false,false,false,false,true", counts.join(","));
  }

  @TestMethod
  public countsNoEarlierAnswerInAPageBeforeOrAfterThePersonsOwn(): void {
    const harness = new GateHarness();
    const counts: boolean[] = [];
    const showAt = (index: number, address: string = "https://example.com/next"): void => {
      harness.show(address, index);
      counts.push(harness.allows());
    };
    const loadAt = (index: number, last: number = index): void => {
      harness.load("https://example.com/next", harness.gate.controlCount, "https://example.com/next", index, last);
      counts.push(harness.allows());
    };
    harness.choose(WebViewPermission.Camera, WebViewPermissionSetting.Allow);
    loadAt(3);
    showAt(1);
    harness.take();
    harness.isControlled = false;
    loadAt(2);
    showAt(3);
    showAt(0, "about:blank");
    showAt(1);
    showAt(2);
    loadAt(3);
    showAt(2);
    loadAt(2, 3);
    showAt(3);
    loadAt(3);

    Assert.areEqual("true,true,true,true,true,false,false,true,false,false,false,true", counts.join(","));
  }

  @TestMethod
  public async keepsABlockGivenInAPageAnAgentHasControlledAndTheMarkOfAPageItLoads(): Promise<void> {
    const harness = new GateHarness();
    harness.take();
    harness.show("https://example.com/next");
    harness.isControlled = false;
    harness.choose(WebViewPermission.Camera, WebViewPermissionSetting.Allow);

    const asked = harness.askAsync([WebViewPermission.Microphone]);
    await harness.waitForQuestionAsync();
    harness.gate.answer("1", WebViewPermissionAnswer.Block);

    Assert.areEqual("false,false,Block", [await asked, harness.allows(), harness.book.find(GateHarness.SITE, WebViewPermission.Microphone)].join(","));
  }

  @TestMethod
  public async asksAboutProtectedContentWithoutAPressOnlyWhenItIsDeclaredAndNoAgentControlsThePage(): Promise<void> {
    const content = [WebViewPermission.ProtectedContent];
    const undeclared = new GateHarness([WebViewPermission.Camera]);
    const controlled = new GateHarness();
    controlled.choose(WebViewPermission.ProtectedContent, WebViewPermissionSetting.Allow);
    controlled.take();
    const harness = new GateHarness();
    harness.isPressed = false;
    harness.wasPressedAsync = () => Promise.resolve(false);

    const asked = harness.askAsync(content);
    await harness.waitForQuestionAsync();
    harness.gate.answer("1", WebViewPermissionAnswer.Allow);

    Assert.isTrue(await asked);
    Assert.isTrue(harness.allows(content));
    Assert.isFalse(await undeclared.askAsync(content));
    Assert.isFalse(await controlled.askAsync(content));
    Assert.areEqual("refused permission", undeclared.told.join("|"));
    Assert.areEqual("refused permission", controlled.told.join("|"));
    Assert.areEqual("PermissionRequested {\"id\":\"1\",\"origin\":\"https://example.com\",\"permissions\":[\"ProtectedContent\"],\"fromPress\":false,\"canRemember\":true}", harness.told.join("|"));
  }

  @TestMethod
  public async saysThatAPageHoldsDevicesUntilTheNextPage(): Promise<void> {
    const harness = new GateHarness();
    for (const permission of [WebViewPermission.ClipboardRead, WebViewPermission.ProtectedContent, WebViewPermission.Camera])
      harness.choose(permission, WebViewPermissionSetting.Allow);

    await harness.askAsync(WebViewPermissionGateTests.READ);
    const afterRead = harness.gate.holdsDevices;
    await harness.askAsync([WebViewPermission.ProtectedContent]);
    const afterContent = harness.gate.holdsDevices;
    await harness.askAsync();
    const afterCamera = harness.gate.holdsDevices;
    harness.show("https://example.com/next");

    Assert.areEqual("false,false,true,false", [afterRead, afterContent, afterCamera, harness.gate.holdsDevices].join(","));
  }

  @TestMethod
  @TestData("https://example.com", WebViewPermission.Camera, true)
  @TestData("https://example.com", WebViewPermission.ClipboardRead, false)
  @TestData("https://example.net", WebViewPermission.Camera, false)
  @TestData("every site", WebViewPermission.Microphone, true)
  @TestData("every site", WebViewPermission.ClipboardRead, false)
  public async saysWhetherItsPageHoldsWhatThePersonTakesBack(origin: string, permission: WebViewPermission, isHeld: boolean): Promise<void> {
    const harness = new GateHarness();
    for (const allowed of WebViewPermissionGateTests.CALL)
      harness.choose(allowed, WebViewPermissionSetting.Allow);
    const taken = origin === "every site" ? null : origin;
    const before = harness.gate.takeBack(taken, [permission]);

    await harness.askAsync(WebViewPermissionGateTests.CALL);
    const during = harness.gate.takeBack(taken, [permission]);
    const held = harness.gate.heldDevices.join("+");
    harness.gate.noteDevicesEnded();

    Assert.areEqual(`false,${isHeld},Camera+Microphone,false,`, [before, during, held, harness.gate.takeBack(taken, [permission]), harness.gate.heldDevices.join("+")].join(","));
  }

  @TestMethod
  @TestData("https://example.com", WebViewPermission.Camera, false)
  @TestData("every site", WebViewPermission.Camera, false)
  @TestData("https://example.net", WebViewPermission.Camera, true)
  @TestData("https://example.com", WebViewPermission.Microphone, true)
  public async forgetsAnAllowanceForOnceThatThePersonTakesBack(origin: string, permission: WebViewPermission, isKept: boolean): Promise<void> {
    const harness = new GateHarness();
    const asked = harness.askAsync();
    await harness.waitForQuestionAsync();
    harness.gate.answer("1", WebViewPermissionAnswer.AllowOnce);
    await asked;

    harness.gate.takeBack(origin === "every site" ? null : origin, [permission]);

    Assert.areEqual(isKept, harness.allows());
  }

  @TestMethod
  @TestData("https://example.com", WebViewPermission.Camera, false)
  @TestData("every site", WebViewPermission.Microphone, false)
  @TestData("https://example.net", WebViewPermission.Camera, true)
  @TestData("https://example.com", WebViewPermission.ClipboardRead, true)
  public async givesNothingThePersonTookBackWhileTheSystemAsked(origin: string, permission: WebViewPermission, isGiven: boolean): Promise<void> {
    const harness = new GateHarness();
    for (const allowed of WebViewPermissionGateTests.CALL)
      harness.choose(allowed, WebViewPermissionSetting.Allow);
    harness.answerSystemAsync = () => {
      harness.gate.takeBack(origin === "every site" ? null : origin, [permission]);
      return Promise.resolve(true);
    };

    const given = await harness.askAsync(WebViewPermissionGateTests.CALL);

    Assert.areEqual(`${isGiven},${isGiven}`, `${given},${harness.gate.holdsDevices}`);
  }

  @TestMethod
  @TestData(WebViewPermission.Camera, WebViewPermission.Microphone, "Ask")
  @TestData(WebViewPermission.Camera, WebViewPermission.Microphone, "Block")
  @TestData(WebViewPermission.Camera, WebViewPermission.Microphone, "clear")
  @TestData(WebViewPermission.Microphone, WebViewPermission.Camera, "Ask")
  @TestData(WebViewPermission.Microphone, WebViewPermission.Camera, "Block")
  @TestData(WebViewPermission.Microphone, WebViewPermission.Camera, "clear")
  public async givesNeitherDeviceOnceTheEarlierOneIsTakenBackDuringTheQuestionAboutTheOther(allowed: WebViewPermission, asked: WebViewPermission, way: string): Promise<void> {
    const harness = new GateHarness();
    harness.choose(allowed, WebViewPermissionSetting.Allow);
    const given = harness.askAsync(WebViewPermissionGateTests.CALL);
    await harness.waitForQuestionAsync();

    harness.change(way, allowed);
    const isAnswered = harness.gate.answer("1", WebViewPermissionAnswer.Allow);

    Assert.areEqual("false,false,false", `${isAnswered},${await given},${harness.gate.holdsDevices}`);
    Assert.areEqual("PermissionSettled {\"id\":\"1\"}", harness.told.slice(1).join("|"));
    Assert.areEqual(WebViewPermissionSetting.Ask, harness.book.find(GateHarness.SITE, asked));
    Assert.areEqual(0, harness.systemAsks.length);
  }

  @TestMethod
  @TestData("Ask", WebViewPermissionSetting.Ask)
  @TestData("Block", WebViewPermissionSetting.Block)
  @TestData("clear", WebViewPermissionSetting.Ask)
  public async endsAQuestionAboutADeviceThePersonDecidedOnElsewhereSoItsAnswerChangesNothing(way: string, kept: WebViewPermissionSetting): Promise<void> {
    const harness = new GateHarness();
    const given = harness.askAsync();
    await harness.waitForQuestionAsync();

    harness.change(way, WebViewPermission.Camera);
    const isAnswered = harness.gate.answer("1", WebViewPermissionAnswer.Allow);

    Assert.areEqual("false,false", `${isAnswered},${await given}`);
    Assert.areEqual(kept, harness.book.find(GateHarness.SITE, WebViewPermission.Camera));
  }

  @TestMethod
  public async keepsAQuestionOpenWhileThePersonAllowsElsewhereWhatItAsksFor(): Promise<void> {
    const harness = new GateHarness();
    const given = harness.askAsync();
    await harness.waitForQuestionAsync();

    harness.choose(WebViewPermission.Camera, WebViewPermissionSetting.Allow);
    const told = harness.told.length;
    const isAnswered = harness.gate.answer("1", WebViewPermissionAnswer.AllowOnce);

    Assert.areEqual("1,true,true", `${told},${isAnswered},${await given}`);
    Assert.areEqual(WebViewPermissionSetting.Allow, harness.book.find(GateHarness.SITE, WebViewPermission.Camera));
  }

  @TestMethod
  @TestData("https://example.net", WebViewPermission.Camera)
  @TestData("https://example.com", WebViewPermission.ClipboardRead)
  public async keepsAQuestionThatAnotherChangeDoesNotTouch(origin: string, permission: WebViewPermission): Promise<void> {
    const harness = new GateHarness();
    harness.choose(WebViewPermission.Camera, WebViewPermissionSetting.Allow);
    const given = harness.askAsync(WebViewPermissionGateTests.CALL);
    await harness.waitForQuestionAsync();

    harness.gate.takeBack(origin, [permission]);

    Assert.isTrue(harness.gate.answer("1", WebViewPermissionAnswer.AllowOnce));
    Assert.isTrue(await given);
  }

  @TestMethod
  public async keepsAQuestionForTheRequestThatStillNeedsItsAnswer(): Promise<void> {
    const harness = new GateHarness();
    harness.choose(WebViewPermission.Camera, WebViewPermissionSetting.Allow);
    const both = harness.askAsync(WebViewPermissionGateTests.CALL);
    const microphone = harness.askAsync([WebViewPermission.Microphone]);
    await harness.waitForQuestionAsync();

    harness.change("Block", WebViewPermission.Camera);
    const isAnswered = harness.gate.answer("1", WebViewPermissionAnswer.AllowOnce);

    Assert.areEqual("true,false,true", `${isAnswered},${await both},${await microphone}`);
    Assert.areEqual("Microphone", harness.gate.heldDevices.join(","));
  }

  @TestMethod
  public async readsNoClipboardThePersonTookBackWhileThePressWasChecked(): Promise<void> {
    const harness = new GateHarness();
    harness.choose(WebViewPermission.ClipboardRead, WebViewPermissionSetting.Allow);
    harness.wasPressedAsync = () => {
      harness.change("Block", WebViewPermission.ClipboardRead);
      return Promise.resolve(true);
    };

    Assert.isFalse(await harness.askAsync(WebViewPermissionGateTests.READ));
    Assert.areEqual("", harness.told.join("|"));
  }

  @TestMethod
  public async refusesAPageWhoseOwnOriginIsNotTheSiteItNames(): Promise<void> {
    const harness = new GateHarness();
    harness.choose(WebViewPermission.Camera, WebViewPermissionSetting.Allow);
    const answers: boolean[] = [];

    for (const origin of ["null", "https://example.net", null]) {
      harness.origin = origin;
      answers.push(harness.allows(), await harness.askAsync());
    }

    Assert.isFalse(answers.includes(true));
    Assert.areEqual("refused permission|refused permission|refused permission", harness.told.join("|"));
  }

  @TestMethod
  public async givesThePageTheFocusBeforeItReadsTheClipboard(): Promise<void> {
    const harness = new GateHarness();
    const steps: string[] = [];
    harness.focusAsync = () => {
      steps.push("focus");
      return Promise.resolve();
    };

    const asked = harness.askAsync(WebViewPermissionGateTests.READ).then(t => steps.push(`answer ${t}`));
    await harness.waitForQuestionAsync();
    Assert.areEqual(0, steps.length);
    harness.gate.answer("1", WebViewPermissionAnswer.AllowOnce);
    await asked;
    harness.choose(WebViewPermission.Camera, WebViewPermissionSetting.Allow);
    await harness.askAsync();

    Assert.areEqual("focus|answer true", steps.join("|"));
  }

  @TestMethod
  public async refusesWhenAnAgentTookControlWhileTheSystemAsked(): Promise<void> {
    const harness = new GateHarness();
    harness.choose(WebViewPermission.Camera, WebViewPermissionSetting.Allow);
    harness.answerSystemAsync = () => {
      harness.take();
      harness.isControlled = false;
      return Promise.resolve(true);
    };

    Assert.isFalse(await harness.askAsync());
    Assert.isFalse(harness.gate.holdsDevices);
    Assert.areEqual("refused permission", harness.told.join("|"));
  }

  @TestMethod
  public async readsTheClipboardOnlyAfterThePersonsOwnPressInThePage(): Promise<void> {
    const harness = new GateHarness();
    harness.choose(WebViewPermission.ClipboardRead, WebViewPermissionSetting.Allow);

    const pressed = await harness.askAsync(WebViewPermissionGateTests.READ);
    harness.isPressed = false;
    const unpressed = await harness.askAsync(WebViewPermissionGateTests.READ);
    harness.isPressed = true;
    harness.wasPressedAsync = () => Promise.resolve(false);
    const elsewhere = await harness.askAsync(WebViewPermissionGateTests.READ);
    harness.wasPressedAsync = () => {
      harness.relays += 1;
      return Promise.resolve(true);
    };
    const relayed = await harness.askAsync(WebViewPermissionGateTests.READ);

    Assert.areEqual("true,false,false,false", [pressed, unpressed, elsewhere, relayed].join(","));
    Assert.areEqual("PermissionUsed {\"origin\":\"https://example.com\",\"permissions\":[\"ClipboardRead\"]}|refused permission|refused permission|refused permission", harness.told.join("|"));
  }

  @TestMethod
  public async refusesWhenAnAgentTakesPartBeforeThePersonAnswers(): Promise<void> {
    const harness = new GateHarness();
    const relayed = harness.askAsync(WebViewPermissionGateTests.READ);
    await harness.waitForQuestionAsync();
    harness.relays += 1;
    harness.gate.answer("1", WebViewPermissionAnswer.AllowOnce);
    const afterRelay = await relayed;
    harness.gate.forgetOnce();
    const camera = harness.askAsync();
    const controlled = harness.askAsync(WebViewPermissionGateTests.READ);
    await harness.waitForQuestionAsync(3);
    harness.gate.noteControl();

    Assert.areEqual("false,false,false", [afterRelay, await camera, await controlled].join(","));
    Assert.isFalse(harness.gate.answer("2", WebViewPermissionAnswer.AllowOnce));
    Assert.isFalse(harness.gate.answer("3", WebViewPermissionAnswer.Allow));
    Assert.areEqual("refused permission|PermissionSettled {\"id\":\"2\"}|PermissionSettled {\"id\":\"3\"}", harness.told.filter(t => !t.startsWith("PermissionRequested")).join("|"));
  }

  @TestMethod
  public async endsAQuestionWithThePageThatAsked(): Promise<void> {
    const harness = new GateHarness();
    const asked = harness.askAsync();
    await harness.waitForQuestionAsync();
    harness.show("https://example.com/next");
    const isAnswered = harness.gate.answer("1", WebViewPermissionAnswer.Allow);
    harness.wasPressedAsync = () => {
      harness.gate.leave();
      return Promise.resolve(true);
    };
    const gone = await harness.askAsync(WebViewPermissionGateTests.READ);

    Assert.areEqual("false,false,false", [await asked, isAnswered, gone].join(","));
    Assert.areEqual("PermissionSettled {\"id\":\"1\"}", harness.told.slice(1).join("|"));
    Assert.areEqual(0, harness.book.all.length);
  }

  @TestMethod
  public async refusesWhatTheSystemRefusesAndSaysSoAndGivesALeftPageNothing(): Promise<void> {
    const harness = new GateHarness();
    harness.choose(WebViewPermission.Camera, WebViewPermissionSetting.Allow);
    harness.answerSystemAsync = () => Promise.resolve(false);
    const refused = await harness.askAsync();
    harness.answerSystemAsync = () => {
      harness.gate.leave();
      return Promise.resolve(true);
    };
    harness.choose(WebViewPermission.Microphone, WebViewPermissionSetting.Allow);
    const left = await harness.askAsync(WebViewPermissionGateTests.CALL);

    Assert.areEqual("false,false", [refused, left].join(","));
    Assert.areEqual("refused systemPermission", harness.told.join("|"));
    Assert.areEqual("Camera,Camera", harness.systemAsks.join(","));
  }
}
