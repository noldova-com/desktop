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
import { WebViewKeyAccount } from "@noldova/desktop.protocol";

import { WebViewSecurityKey } from "../../src/services/web-view-security-key.js";
import { FakePopUpWindow } from "../fixtures/fake-pop-up-window.fixture.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";

@TestClass
export class WebViewSecurityKeyTests {
  private static readonly ACCOUNTS: readonly WebViewKeyAccount[] = [new WebViewKeyAccount("one", "Ada"), new WebViewKeyAccount("two", "Grace")];

  private readonly guest: FakeWebViewContents = new FakeWebViewContents(5);
  private readonly popUp: FakeWebViewContents = new FakeWebViewContents(6);
  private readonly told: string[] = [];
  private readonly logs: string[] = [];
  private readonly chosen: (string | null)[] = [];
  private readonly limits: (() => void)[] = [];
  private isAgents: boolean = false;
  private time: number = 5000;
  private readonly key: WebViewSecurityKey = this.create(true);

  public constructor() {
    this.guest.url = "https://example.com/sign-in";
    this.popUp.url = "about:blank";
  }

  @TestMethod
  public showsARequestAndTakesItAwayOnceItEnds(): void {
    const isTaken = [this.note("KeyAsked,https://example.com"), this.note("KeyEnded"), this.note("Entered"), this.receive("Runtime.bindingCalled", { name: "noldovaNoteWheel" })];

    Assert.areEqual("true,true,false,false", isTaken.join(","));
    Assert.areEqual("asked 1 https://example.com null 0|settled 1", this.told.join("|"));
    Assert.areEqual(0, this.stops(this.guest));
  }

  @TestMethod
  public namesTheSiteOfAFrameBesideThePagesAndOfAPageWithoutAnAddressItsOwn(): void {
    this.note("KeyAsked,https://login.example.net", 4, "frame-1");
    this.note("KeyEnded", 4, "frame-1");
    this.note("KeyAsked,https://example.com", 1, String.empty, this.popUp);

    Assert.areEqual("asked 1 https://example.com https://login.example.net 0|settled 1|asked 2 https://example.com null 0", this.told.join("|"));
  }

  @TestMethod
  public endsTheRequestOnCancelAndShowsNoOtherUntilThePersonsNextPress(): void {
    this.note("KeyAsked,https://example.com", 3, "frame-1");
    const answers = [this.key.answer("9", null), this.key.answer("1", null), this.key.answer("1", null)];
    this.note("KeyAsked,https://example.com");
    const stops = this.stops(this.guest);
    this.key.notePress();
    this.note("KeyAsked,https://example.com");

    Assert.areEqual("false,true,false", answers.join(","));
    Assert.areEqual(2, stops);
    Assert.areEqual("frame-1 Runtime.evaluate", this.guest.debugger.framed.join(","));
    Assert.areEqual("asked 1 https://example.com null 0|asked 2 https://example.com null 0", this.told.join("|"));
  }

  @TestMethod
  public refusesASecondAskerAPageWithoutASiteAndAnAgentsPage(): void {
    this.note("KeyAsked,null");
    this.isAgents = true;
    this.note("KeyAsked,https://example.com");
    this.isAgents = false;
    this.note("KeyAsked,https://example.com");
    this.note("KeyAsked,https://example.net", 2);
    this.note("KeyEnded", 2);

    Assert.areEqual(3, this.stops(this.guest));
    Assert.areEqual("asked 1 https://example.com null 0", this.told.join("|"));
  }

  @TestMethod
  public refusesEveryRequestOfAModuleThatShowsNone(): void {
    const key = this.create(false);
    key.receive(this.guest, "Runtime.bindingCalled", { name: "noldovaNoteVideo", payload: "KeyAsked,https://example.com", executionContextId: 1 }, String.empty);

    Assert.areEqual(1, this.stops(this.guest));
    Assert.areEqual(0, this.told.length);
  }

  @TestMethod
  public takesTheOnlyAccountAndLetsThePersonPickFromSeveral(): void {
    this.note("KeyAsked,https://example.com");
    this.choose(WebViewSecurityKeyTests.ACCOUNTS.slice(0, 1));
    const early = this.key.answer("1", "one");
    this.choose(WebViewSecurityKeyTests.ACCOUNTS);
    this.choose(WebViewSecurityKeyTests.ACCOUNTS);
    const answers = [this.key.answer("1", "three"), this.key.answer("1", "two"), this.key.answer("1", "two")];
    this.note("KeyEnded");

    Assert.areEqual("one,null,two", this.chosen.map(String).join(","));
    Assert.areEqual("false,false,true,false", [early, ...answers].join(","));
    Assert.areEqual("asked 1 https://example.com null 0|asked 1 https://example.com null 2|settled 1", this.told.join("|"));
  }

  @TestMethod
  public choosesNoAccountForAnAgentAnotherPageOrACancelledRequest(): void {
    this.choose([]);
    this.note("KeyAsked,https://example.com");
    this.choose(WebViewSecurityKeyTests.ACCOUNTS, 6);
    this.isAgents = true;
    this.choose(WebViewSecurityKeyTests.ACCOUNTS.slice(0, 1));
    this.isAgents = false;
    const open = this.chosen.length;
    this.choose(WebViewSecurityKeyTests.ACCOUNTS);
    const whileAsked = this.chosen.length;
    this.key.answer("1", null);

    Assert.areEqual("3,3", [open, whileAsked].join(","));
    Assert.areEqual("null,null,null,null", this.chosen.map(String).join(","));
  }

  @TestMethod
  public letsThePersonPickFromAccountsThatComeBeforeTheirRequest(): void {
    this.choose(WebViewSecurityKeyTests.ACCOUNTS);
    this.note("KeyAsked,https://example.com", 1, String.empty, this.popUp);
    this.note("KeyEnded", 1, String.empty, this.popUp);
    const whileHeld = this.chosen.length;
    this.note("KeyAsked,https://example.com");
    this.limits.forEach(t => t());
    const isAnswered = this.key.answer("2", "two");

    Assert.areEqual(0, whileHeld);
    Assert.isTrue(isAnswered);
    Assert.areEqual("two", this.chosen.map(String).join(","));
    Assert.areEqual("asked 1 https://example.com null 0|settled 1|asked 2 https://example.com null 0|asked 2 https://example.com null 2", this.told.join("|"));
  }

  @TestMethod
  public async asksOnThePopUpForAccountsThatComeBeforeTheirRequest(): Promise<void> {
    const window = new FakePopUpWindow(6);
    window.answerAsync = () => Promise.resolve({ response: 1, checkboxChecked: false });
    this.key.choose(6, "https://example.com", WebViewSecurityKeyTests.ACCOUNTS, t => this.chosen.push(t), window);
    this.note("KeyAsked,https://example.com", 1, String.empty, window.contents);
    await yieldTurn();

    Assert.areEqual("two", this.chosen.map(String).join(","));
    Assert.areEqual(1, window.questions.length);
  }

  @TestMethod
  @TestData("limit")
  @TestData("refused request")
  @TestData("new page")
  @TestData("closed page")
  @TestData("closed view")
  @TestData("newer accounts")
  public async refusesEarlyAccountsOnceTheirRequestCanNoLongerCome(end: string): Promise<void> {
    this.choose(WebViewSecurityKeyTests.ACCOUNTS);
    this.key.end(this.popUp);
    const whileHeld = this.chosen.length;
    if (end === "limit")
      this.limits.forEach(t => t());
    else if (end === "refused request")
      this.note("KeyAsked,null");
    else if (end === "new page")
      this.receive("Page.frameNavigated", { frame: { id: "main" } });
    else if (end === "closed page")
      this.key.end(this.guest);
    else if (end === "closed view")
      this.key.end();
    else
      this.choose(WebViewSecurityKeyTests.ACCOUNTS);
    await yieldTurn();
    const refused = this.chosen.map(String).join(",");
    this.note("KeyAsked,https://example.com");

    Assert.areEqual(0, whileHeld);
    Assert.areEqual("null", refused);
    Assert.areEqual(end === "newer accounts" ? 2 : 1, this.told.length);
  }

  @TestMethod
  public refusesEarlyAccountsAtOnceForAnAgentAViewWithoutKeysOrAfterThePersonsCancel(): void {
    this.isAgents = true;
    this.choose(WebViewSecurityKeyTests.ACCOUNTS);
    this.isAgents = false;
    this.create(false).choose(5, "https://example.com", WebViewSecurityKeyTests.ACCOUNTS, t => this.chosen.push(t));
    this.note("KeyAsked,https://example.com");
    this.key.answer("1", null);
    this.choose(WebViewSecurityKeyTests.ACCOUNTS);

    Assert.areEqual("null,null,null", this.chosen.map(String).join(","));
    Assert.areEqual(0, this.limits.length);
  }

  @TestMethod
  @TestData(999, "one")
  @TestData(1000, "null")
  public offersEarlyAccountsOnlyWithinTheirSecondThoughTheTimerIsLate(elapsed: number, expected: string): void {
    this.choose(WebViewSecurityKeyTests.ACCOUNTS);
    this.time += elapsed;
    this.note("KeyAsked,https://example.com");
    this.limits.forEach(t => t());
    this.key.answer("1", "one");

    Assert.areEqual(expected, this.chosen.map(String).join(","));
    Assert.areEqual(expected === "one" ? 2 : 1, this.told.length);
  }

  @TestMethod
  @TestData(1, false)
  @TestData(1, true)
  @TestData(2, false)
  @TestData(2, true)
  public refusesAccountsWithoutASiteAtOnce(count: number, isAsked: boolean): void {
    if (isAsked)
      this.note("KeyAsked,https://example.com");
    this.choose(WebViewSecurityKeyTests.ACCOUNTS.slice(0, count), 5, "null");

    Assert.areEqual("null", this.chosen.map(String).join(","));
    Assert.areEqual(0, this.limits.length);
    Assert.areEqual(isAsked ? 1 : 0, this.told.length);
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public offersAccountsOnlyToARequestOfTheSiteThatAskedForThem(isEarly: boolean): void {
    if (!isEarly)
      this.note("KeyAsked,https://example.com");
    this.choose(WebViewSecurityKeyTests.ACCOUNTS, 5, "https://login.example.net");
    if (isEarly)
      this.note("KeyAsked,https://example.com");
    const refused = this.chosen.map(String).join(",");
    this.note("KeyEnded");
    this.note("KeyAsked,https://login.example.net", 4, "frame-1");
    this.choose(WebViewSecurityKeyTests.ACCOUNTS, 5, "https://login.example.net");
    this.key.answer("2", "one");

    Assert.areEqual("null", refused);
    Assert.areEqual("null,one", this.chosen.map(String).join(","));
    Assert.areEqual(["asked 1 https://example.com null 0", "settled 1", "asked 2 https://example.com https://login.example.net 0", "asked 2 https://example.com https://login.example.net 2"].join("|"), this.told.join("|"));
  }

  @TestMethod
  public async asksForTheAccountOnThePopUpItselfAndTellsTheModuleNothingOfIt(): Promise<void> {
    const window = await this.askOnPopUpAsync(WebViewSecurityKeyTests.ACCOUNTS, 1);
    this.note("KeyEnded", 1, String.empty, window.contents);

    Assert.areEqual("two", this.chosen.map(String).join(","));
    Assert.areEqual("asked 1 https://example.com null 0|settled 1", this.told.join("|"));
    Assert.areEqual(0, this.stops(window.contents));
    Assert.areEqual(JSON.stringify([["none", "example.com asks which account on your security key to use.", "Account 1: Ada\nAccount 2: Grace", ["Account 1", "Account 2", "Cancel"], 2, 2]]),
      JSON.stringify(window.questions.map(t => [t.type, t.message, t.detail, t.buttons, t.defaultId, t.cancelId])));
  }

  @TestMethod
  public async showsFourAccountsAtATimeWithNamesThatFitAndStartsAgainAfterTheLast(): Promise<void> {
    const names = ["Ada\nLovelace", " ", "x".repeat(81), "Grace", "Joan"];
    const window = await this.askOnPopUpAsync(names.map((t, index) => new WebViewKeyAccount(String(index), t)), 4, 1, 3);

    Assert.areEqual("3", this.chosen.map(String).join(","));
    const first = "Account 1,Account 2,Account 3,Account 4,More accounts…,Cancel";
    Assert.areEqual([first, "Account 5,More accounts…,Cancel", first].join("|"), window.questions.map(t => t.buttons?.join(",")).join("|"));
    Assert.areEqual(`Account 1: Ada Lovelace\nAccount 2: without a name\nAccount 3: ${"x".repeat(80)}…\nAccount 4: Grace|Account 5: Joan`,
      window.questions.slice(0, 2).map(t => t.detail).join("|"));
  }

  @TestMethod
  public async takesInvisibleCharactersOutOfANameAndTellsEqualNamesApartByTheirNumber(): Promise<void> {
    const names = ["Ada", "\u202eA\u0000da", "Cancel"];
    const window = await this.askOnPopUpAsync(names.map((t, index) => new WebViewKeyAccount(String(index), t)), 1);

    Assert.areEqual("1", this.chosen.map(String).join(","));
    Assert.areEqual("Account 1: Ada\nAccount 2: Ada\nAccount 3: Cancel", window.questions.map(t => t.detail).join("|"));
    Assert.areEqual("Account 1,Account 2,Account 3,Cancel", window.questions.map(t => t.buttons?.join(",")).join("|"));
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async endsTheRequestWhenThePersonCancelsOnThePopUpOrItsBoxFails(isFailure: boolean): Promise<void> {
    const window = await this.askOnPopUpAsync(WebViewSecurityKeyTests.ACCOUNTS, isFailure ? -1 : 2);
    this.note("KeyAsked,https://example.com", 1, String.empty, window.contents);

    Assert.areEqual("null", this.chosen.map(String).join(","));
    Assert.areEqual("asked 1 https://example.com null 0|settled 1", this.told.join("|"));
    Assert.areEqual(2, this.stops(window.contents));
  }

  @TestMethod
  @TestData("page")
  @TestData("module")
  @TestData("pop-up")
  public async closesThePopUpsBoxOnceThePageTheModuleOrTheClosedPopUpEndsTheRequest(end: string): Promise<void> {
    const window = new FakePopUpWindow(6);
    window.answerAsync = options => new Promise(resolve => {
      options.signal?.addEventListener("abort", () => resolve({ response: 2, checkboxChecked: false }));
    });
    this.askOnPopUp(window, WebViewSecurityKeyTests.ACCOUNTS);
    if (end === "module")
      this.key.answer("1", null);
    else if (end === "pop-up")
      this.key.end(window.contents);
    else
      this.note("KeyEnded", 1, String.empty, window.contents);
    await yieldTurn();
    this.note("KeyAsked,https://example.com", 1, String.empty, window.contents);

    Assert.areEqual("null", this.chosen.map(String).join(","));
    Assert.areEqual(end === "module" ? "asked 1 https://example.com null 0" : "asked 1 https://example.com null 0|settled 1|asked 2 https://example.com null 0", this.told.join("|"));
  }

  @TestMethod
  public async namesTheFramesSiteBesideThePopUpsInItsBox(): Promise<void> {
    const window = new FakePopUpWindow(6);
    window.contents.url = "https://example.com/sign-in";
    this.note("KeyAsked,https://login.example.net", 4, "frame-1", window.contents);
    this.key.choose(6, "https://login.example.net", WebViewSecurityKeyTests.ACCOUNTS, t => this.chosen.push(t), window);
    await yieldTurn();

    Assert.areEqual("login.example.net, on example.com, asks which account on your security key to use.", window.questions.map(t => t.message).join("|"));
  }

  @TestMethod
  @TestData("Page.frameNavigated", "{\"frame\":{\"id\":\"main\"}}", "")
  @TestData("Target.detachedFromTarget", "{\"sessionId\":\"frame-1\"}", "")
  public takesTheRequestAwayWithItsPageOrItsFramesConnection(method: string, params: string, session: string): void {
    this.note("KeyAsked,https://example.com", 1, "frame-1");
    this.receive("Target.detachedFromTarget", { sessionId: "frame-2" });
    this.key.receive(this.popUp, method, JSON.parse(params), session);
    const before = this.told.length;
    this.receive(method, JSON.parse(params), session);
    this.receive(method, JSON.parse(params), session);

    Assert.areEqual(1, before);
    Assert.areEqual("settled 1", this.told.slice(1).join("|"));
  }

  @TestMethod
  @TestData("Page.frameNavigated", "{\"frame\":{\"id\":\"a\",\"parentId\":\"main\"}}", "", false)
  @TestData("Page.frameNavigated", "{}", "frame-1", false)
  @TestData("Page.frameDetached", "{\"frameId\":\"a\"}", "", false)
  @TestData("Page.frameDetached", "{\"frameId\":\"a\"}", "", true)
  public async takesTheRequestAwayWithItsFrameOnly(method: string, params: string, session: string, isThere: boolean): Promise<void> {
    this.receive(method, JSON.parse(params), session);
    this.note("KeyAsked,https://example.com");
    this.guest.debugger.replies.set("Runtime.evaluate", () => isThere ? Promise.resolve({}) : Promise.reject(new Error("Cannot find context with specified id")));
    this.receive(method, JSON.parse(params), session);
    this.receive(method, JSON.parse(params), session);
    await yieldTurn();

    Assert.areEqual(isThere ? 1 : 2, this.told.length);
  }

  @TestMethod
  public endsTheRequestOfTheClosedPageOnly(): void {
    this.key.end();
    this.note("KeyAsked,https://example.com");
    this.key.end(this.popUp);
    const before = this.told.length;
    this.key.end(this.guest);
    this.note("KeyAsked,https://example.com");
    this.guest.destroyed = true;
    this.key.end();

    Assert.areEqual(1, before);
    Assert.areEqual(1, this.stops(this.guest));
    Assert.areEqual("asked 1 https://example.com null 0|settled 1|asked 2 https://example.com null 0|settled 2", this.told.join("|"));
  }

  @TestMethod
  @TestData("Cannot find context with specified id", "")
  @TestData("Broken pipe", "Web view 1 could not end a page's request for a security key: Error: Broken pipe")
  public async logsARequestItCouldNotEndUnlessItsPageIsGone(failure: string, expected: string): Promise<void> {
    this.guest.debugger.replies.set("Runtime.evaluate", () => Promise.reject(new Error(failure)));
    this.note("KeyAsked,null");
    await yieldTurn();

    Assert.areEqual(expected, this.logs.join("|"));
  }

  private create(isOffered: boolean): WebViewSecurityKey {
    return new WebViewSecurityKey("1", isOffered, () => this.isAgents, (kind, details) => {
      const accounts = details["accounts"];
      this.told.push(kind === "SecurityKeySettled" ? `settled ${details["id"]}` : `asked ${details["id"]} ${details["origin"]} ${details["frameOrigin"]} ${Array.isArray(accounts) ? accounts.length : "none"}`);
    }, (_milliseconds, signal) => new Promise((resolve, reject) => {
      this.limits.push(resolve);
      signal.addEventListener("abort", () => reject(new Error("The wait was aborted.")), { once: true });
    }), () => this.time, t => this.logs.push(t));
  }

  private note(payload: string, context: number = 1, session: string = String.empty, guest: FakeWebViewContents = this.guest): boolean {
    return this.key.receive(guest, "Runtime.bindingCalled", { name: "noldovaNoteVideo", payload, executionContextId: context }, session);
  }

  private receive(method: string, params: unknown, session: string = String.empty): boolean {
    return this.key.receive(this.guest, method, params, session);
  }

  private choose(accounts: readonly WebViewKeyAccount[], contents: number = 5, origin: string = "https://example.com"): void {
    this.key.choose(contents, origin, accounts, t => this.chosen.push(t));
  }

  private askOnPopUp(window: FakePopUpWindow, accounts: readonly WebViewKeyAccount[]): void {
    window.contents.url = "https://example.com/sign-in";
    this.note("KeyAsked,https://example.com", 1, String.empty, window.contents);
    this.key.choose(6, "https://example.com", accounts, t => this.chosen.push(t), window);
  }

  private async askOnPopUpAsync(accounts: readonly WebViewKeyAccount[], ...responses: readonly number[]): Promise<FakePopUpWindow> {
    const window = new FakePopUpWindow(6);
    window.answerAsync = () => {
      const response = responses[window.questions.length - 1] ?? -1;
      return response < 0 ? Promise.reject(new Error("The window has gone.")) : Promise.resolve({ response, checkboxChecked: false });
    };
    this.askOnPopUp(window, accounts);
    await yieldTurn();
    return window;
  }

  private stops(guest: FakeWebViewContents): number {
    return guest.debugger.sent.filter(t => JSON.stringify(t.params).includes("noldovaStopKeys")).length;
  }
}
