/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { FakeCredentialsContainer } from "../fixtures/fake-credentials-container.fixture.js";
import { FakeKeyPage } from "../fixtures/fake-key-page.fixture.js";

@TestClass
export class WebViewKeyScriptTests {
  @TestMethod
  public async tellsOfTheFirstRequestOnceItCanBeHeardAndOfTheEndOfTheLast(): Promise<void> {
    using page = new FakeKeyPage();
    page.judge(false);

    const asked = page.answerAsync("credentials.get({ publicKey: {} })");
    page.passTurn();
    const early = page.notes.length;
    page.hear();
    page.passTurn();
    const second = page.answerAsync("credentials.create({ publicKey: {}, signal: new AbortController().signal })");
    page.passTurn();
    const whileOpen = page.notes.join("|");
    FakeCredentialsContainer.answer.resolve("key");

    Assert.areEqual("key,key", (await Promise.all([asked, second])).join(","));
    Assert.areEqual(0, early);
    Assert.areEqual("KeyAsked,https://example.com", whileOpen);
    Assert.areEqual("KeyAsked,https://example.com|KeyEnded", page.notes.join("|"));
  }

  @TestMethod
  public async tellsNothingOfARequestThatEndedBeforeItCouldBeHeard(): Promise<void> {
    using page = new FakeKeyPage();
    page.judge(false);

    FakeCredentialsContainer.answer.reject(new DOMException("Not this site's.", "SecurityError"));
    const answer = await page.answerAsync("credentials.get({ publicKey: {} })");
    page.hear();
    page.passTurn();

    Assert.areEqual("SecurityError", answer);
    Assert.areEqual(0, page.notes.length);
  }

  @TestMethod
  public async endsEachWaitingRequestAsTheStandardDoesWhenThePersonCancels(): Promise<void> {
    using page = new FakeKeyPage();
    page.judge(false);

    const asked = [page.answerAsync("credentials.get({ publicKey: {} })"), page.answerAsync("credentials.get({ publicKey: {}, signal: new AbortController().signal })")];
    page.stop();

    Assert.areEqual("NotAllowedError,NotAllowedError", (await Promise.all(asked)).join(","));
  }

  @TestMethod
  public async asksAndStopsInAWindowWhoseFirstDocumentWasReplaced(): Promise<void> {
    using page = new FakeKeyPage();
    page.judge(false);
    page.hear();

    page.replaceDocument();
    const asked = page.answerAsync("credentials.get({ publicKey: {} })");
    const whileOpen = page.notes.join("|");
    page.replaceDocument();
    page.stop();

    Assert.areEqual("NotAllowedError", await asked);
    Assert.areEqual("KeyAsked,https://example.com", whileOpen);
    Assert.areEqual("KeyAsked,https://example.com|KeyEnded", page.notes.join("|"));
  }

  @TestMethod
  public async asksAndStopsInAWindowThatDeliveredNoEventsWhenTheScriptsRan(): Promise<void> {
    using page = new FakeKeyPage(true, true);
    page.judge(false);
    page.hear();

    page.replaceDocument();
    page.listen();
    const asked = page.answerAsync("credentials.get({ publicKey: {} })");
    const whileOpen = page.notes.join("|");
    page.stop();

    Assert.areEqual("NotAllowedError", await asked);
    Assert.areEqual("KeyAsked,https://example.com", whileOpen);
  }

  @TestMethod
  public async refusesARequestThatNothingJudgesYet(): Promise<void> {
    using page = new FakeKeyPage(true, true);
    page.judge(false);

    Assert.areEqual("NotAllowedError", await page.answerAsync("credentials.get({ publicKey: {} })"));
  }

  @TestMethod
  public refusesToPrintInAWindowThatDeliversNoEventsYet(): void {
    using page = new FakeKeyPage(true, true);
    page.judge(false);

    const early = page.run("document.execCommand('print')");
    page.listen();

    Assert.areEqual("false", String(early));
    Assert.areEqual("true", String(page.run("document.execCommand('print')")));
  }

  @TestMethod
  public async refusesInAWindowThatDeliveredNoEventsAtFirstOnceAnAgentControlsIt(): Promise<void> {
    using page = new FakeKeyPage(false, true);
    page.judge(false);
    page.listen();

    page.judge(true);

    Assert.areEqual("NotAllowedError", await page.answerAsync("credentials.get({ publicKey: {} })"));
  }

  @TestMethod
  public async keepsThePagesOwnEndOfARequest(): Promise<void> {
    using page = new FakeKeyPage();
    page.judge(false);
    page.hear();

    page.run("own = new AbortController(); ended = new AbortController(); ended.abort()");
    const asked = page.answerAsync("credentials.get({ publicKey: {}, signal: own.signal })");
    page.passTurn();
    page.run("own.abort()");
    const answers = [await asked, await page.answerAsync("credentials.get({ publicKey: {}, signal: ended.signal })")];
    page.passTurn();

    Assert.areEqual("AbortError,AbortError", answers.join(","));
    Assert.areEqual("KeyAsked,https://example.com|KeyEnded", page.notes.join("|"));
  }

  @TestMethod
  public async tellsOfARequestWithASignalOfAnotherFrameAndRefusesItForAnAgent(): Promise<void> {
    using page = new FakeKeyPage();
    page.judge(false);
    page.hear();
    page.run(`const read = Object.getOwnPropertyDescriptor(AbortSignal.prototype, "aborted").get;
      class OtherSignal extends EventTarget { get aborted() { return read.call(this); } }
      own = new AbortController();
      other = Object.setPrototypeOf(own.signal, OtherSignal.prototype);`);

    const asked = page.answerAsync("credentials.get({ publicKey: {}, signal: other })");
    page.passTurn();
    const whileOpen = page.notes.join("|");
    page.stop();
    const cancelled = await asked;
    page.judge(true);

    Assert.areEqual("NotAllowedError,NotAllowedError", [cancelled, await page.answerAsync("credentials.create({ publicKey: {}, signal: other })")].join(","));
    Assert.areEqual("KeyAsked,https://example.com", whileOpen);
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async keepsItsRulesInAPageThatChangedItsOwnObjects(hidesPasskeys: boolean): Promise<void> {
    using page = new FakeKeyPage(hidesPasskeys);
    page.judge(false);
    page.run(`seen = [];
      const ended = AbortSignal.abort();
      for (const name of ["signal", "once", "cancelable", "relatedTarget", "apply", "get", "value"])
        Object.defineProperty(Object.prototype, name, { configurable: true, get() { seen.push(name); return name === "signal" ? ended : undefined; } });
      Array.prototype[Symbol.iterator] = function* () { seen.push("iterator"); };`);

    page.judge(true);
    const refused = await page.answerAsync("credentials.get({ publicKey: {}, __proto__: null })");
    page.judge(false);
    const asked = page.answerAsync("credentials.get({ publicKey: {}, signal: new AbortController().signal, __proto__: null })");
    page.stop();

    Assert.areEqual("NotAllowedError,NotAllowedError", [refused, await asked].join(","));
    Assert.areEqual(String.empty, String(page.run("seen.join()")));
  }

  @TestMethod
  @TestData("credentials.get({ password: true })", "key")
  @TestData("credentials.get({ publicKey: null })", "key")
  @TestData("credentials.get({ publicKey: {}, mediation: 'conditional' })", "key")
  @TestData("credentials.get({ publicKey: {}, signal: 'none' })", "key")
  @TestData("credentials.get()", "no options")
  @TestData("credentials.get(null)", "no options")
  @TestData("credentials.get(1)", "no options")
  public async leavesEveryOtherRequestToTheEngineWithoutAWord(script: string, expected: string): Promise<void> {
    using page = new FakeKeyPage();
    page.judge(false);
    page.hear();

    const answer = page.answerAsync(script);
    page.passTurn();
    page.stop();
    FakeCredentialsContainer.answer.resolve("key");

    Assert.areEqual(expected, await answer);
    Assert.areEqual(0, page.notes.length);
  }

  @TestMethod
  public async letsTheEngineReadThePagesOptionsInItsOwnOrder(): Promise<void> {
    using page = new FakeKeyPage();
    page.judge(false);

    const asked = page.answerAsync("credentials.get({ publicKey: {} })");
    FakeCredentialsContainer.answer.resolve("key");
    await asked;

    Assert.areEqual("mediation,password,publicKey,signal", FakeCredentialsContainer.READS.join(","));
  }

  @TestMethod
  @TestData("create", "authenticatorSelection: { authenticatorAttachment: 'platform' }", true)
  @TestData("create", "authenticatorSelection: { authenticatorAttachment: 'cross-platform' }", false)
  @TestData("create", "authenticatorSelection: {}", false)
  @TestData("create", "", false)
  @TestData("get", "authenticatorSelection: { authenticatorAttachment: 'platform' }", false)
  @TestData("get", "allowCredentials: []", false)
  @TestData("get", "allowCredentials: [{ transports: ['internal'] }, { transports: ['hybrid', 'internal'] }]", true)
  @TestData("get", "allowCredentials: [{ transports: ['internal'] }, { transports: ['usb', 'internal'] }]", false)
  @TestData("get", "allowCredentials: [{ transports: [] }]", false)
  @TestData("get", "allowCredentials: [{}]", false)
  @TestData("get", "get allowCredentials() { throw new Error('Not twice.'); }", false)
  public async refusesAtOnceOnlyWhatNoSecurityKeyCanAnswer(method: string, request: string, isRefused: boolean): Promise<void> {
    using page = new FakeKeyPage();
    page.judge(false);
    page.hear();

    const asked = page.answerAsync(`credentials.${method}({ publicKey: { ${request} } })`);
    page.passTurn();
    FakeCredentialsContainer.answer.resolve("key");

    Assert.areEqual(isRefused ? "NotAllowedError" : "key", await asked);
    Assert.areEqual(isRefused ? 0 : 2, page.notes.length);
  }

  @TestMethod
  public async saysThatThisComputerAndAPhoneKeepNoPasskeysAndLeavesTheOtherAnswers(): Promise<void> {
    using page = new FakeKeyPage();
    using windows = new FakeKeyPage(false);

    Assert.areEqual("false", await page.answerAsync("PublicKeyCredential.isConditionalMediationAvailable()"));
    Assert.areEqual(JSON.stringify({ conditionalGet: false, hybridTransport: false, passkeyPlatformAuthenticator: false, relatedOrigins: true }),
      await page.answerAsync("PublicKeyCredential.getClientCapabilities()"));
    Assert.isNotNull(windows);
  }

  @TestMethod
  public async refusesEveryRequestWhileAnAgentControlsThePageAndTakesThemAgainAfterwards(): Promise<void> {
    using page = new FakeKeyPage();
    page.judge(false);
    page.hear();

    page.judge(true);
    const refused = await page.answerAsync("credentials.get({ publicKey: {} })");
    page.judge(false);
    const taken = page.answerAsync("credentials.get({ publicKey: {} })");
    FakeCredentialsContainer.answer.resolve("key");

    Assert.areEqual("NotAllowedError,key", [refused, await taken].join(","));
    Assert.areEqual("The page gets no security key or passkey: an agent controls it.", page.warnings.join("|"));
  }

  @TestMethod
  public async leavesTheEnginesFunctionsOnWindowsUntilAnAgentControlsThePageAndTellsNothingThere(): Promise<void> {
    using page = new FakeKeyPage(false);
    const own = page.run("own = CredentialsContainer.prototype.get");
    page.judge(false);
    page.hear();
    const before = page.run("own === CredentialsContainer.prototype.get");

    page.judge(true);
    const refused = await page.answerAsync("credentials.get({ publicKey: {} })");
    page.judge(false);
    const asked = page.answerAsync("credentials.create({ publicKey: { authenticatorSelection: { authenticatorAttachment: 'platform' } } })");
    page.passTurn();
    FakeCredentialsContainer.answer.resolve("key");

    Assert.isNotNull(own);
    Assert.areEqual("true,NotAllowedError,key,true", [before, refused, await asked, await page.answerAsync("PublicKeyCredential.isConditionalMediationAvailable()")].join(","));
    Assert.areEqual(0, page.notes.length);
  }

  @TestMethod
  public async standsAlsoInAPageAnAgentControlsFromTheStart(): Promise<void> {
    using page = new FakeKeyPage(false);
    page.judge(true);

    Assert.areEqual("NotAllowedError", await page.answerAsync("credentials.create({ publicKey: {} })"));
  }
}
