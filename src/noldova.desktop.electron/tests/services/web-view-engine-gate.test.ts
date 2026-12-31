/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { EventEmitter } from "node:events";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { WebViewHistory } from "../../src/models/web-view-history.js";
import { Resources } from "../../src/resources.js";
import { WebViewEngineGate } from "../../src/services/web-view-engine-gate.js";

class EngineFrame {
  public readonly parent: EngineFrame | null;
  public url: string;

  public constructor(url: string, parent: EngineFrame | null = null) {
    this.url = url;
    this.parent = parent;
  }

  public executeJavaScript(code: string): Promise<string> {
    return Promise.resolve(`${code} ${this.url}`);
  }
}

@TestClass
export class WebViewEngineGateTests {
  private static readonly PACKAGE: string = join("src", "noldova.desktop.electron");
  private static readonly WHOLE: string = "http://person:word@device.example/page";
  private static readonly SHOWN: string = "http://device.example/page";
  private static readonly SIGN_IN: string = "Basic cGVyc29uOndvcmQ=";

  @TestMethod
  @TestData("i-web-view-contents.ts", 50)
  @TestData("i-web-view-session.ts", 20)
  @TestData("i-web-view-debugger.ts", 4)
  public async hidesLoginsInTheAnswerAndTheCallbacksOfEveryMethodTheHostHas(file: string, least: number): Promise<void> {
    const names = await WebViewEngineGateTests.readMembersAsync(file);
    const held: string[] = [];

    for (const name of names.filter(t => !Resources.wholeEngineMembers.includes(t))) {
      const told: unknown[] = [];
      const listener = (...values: unknown[]): number => told.push(values);
      const report = (): object => ({ url: WebViewEngineGateTests.WHOLE, frame: new EngineFrame(WebViewEngineGateTests.WHOLE), icons: [WebViewEngineGateTests.WHOLE], details: { title: `At ${WebViewEngineGateTests.WHOLE}` } });
      const engine = { [name]: (hear: (...values: unknown[]) => void) => {
        hear(report(), WebViewEngineGateTests.WHOLE);
        return report();
      } };
      told.push(new WebViewEngineGate(true).guard(engine)[name]?.(listener));
      const text = JSON.stringify(told);
      if (told.length !== 2 || !text.includes(WebViewEngineGateTests.SHOWN) || text.includes("word"))
        held.push(name);
    }

    Assert.isTrue(names.length >= least, `${names.length}`);
    Assert.areEqual("", held.join(","));
  }

  @TestMethod
  public async hidesLoginsInEveryEventTheHostHears(): Promise<void> {
    const names = await WebViewEngineGateTests.readEventsAsync();
    const engine = new EventEmitter();
    const shown = new WebViewEngineGate(true).guard(engine);
    const told: string[] = [];

    for (const name of names) {
      shown.on(name, (...values: unknown[]) => told.push(`${name} ${JSON.stringify(values)}`));
      engine.emit(name, new EngineFrame(WebViewEngineGateTests.WHOLE), WebViewEngineGateTests.WHOLE, [WebViewEngineGateTests.WHOLE, { url: WebViewEngineGateTests.WHOLE }]);
    }

    Assert.isTrue(["page-favicon-updated", "did-navigate", "will-download", "message"].every(t => names.includes(t)), names.join(","));
    const { SHOWN } = WebViewEngineGateTests;
    Assert.areEqual(names.map(t => `${t} ${JSON.stringify([{ parent: null, url: SHOWN }, SHOWN, [SHOWN, { url: SHOWN }]])}`).join("\n"), told.join("\n"));
  }

  @TestMethod
  public async hidesLoginsInEveryDeclaredMethodAndEventOfTheProtocol(): Promise<void> {
    const declared = await readFile(join(WebViewEngineGateTests.PACKAGE, "tests", "e2e", "fixtures", "modules", "pages", "webViews.json"), "utf8");
    const names = [...declared.matchAll(/"([A-Z][A-Za-z]+\.[a-z][A-Za-z]+)"/g)].map(t => String(t[1]));
    const { SHOWN, SIGN_IN, WHOLE } = WebViewEngineGateTests;
    const report = (name: string): object => ({ name, entries: [{ url: WHOLE, userTypedURL: WHOLE, title: `Panel at ${WHOLE} today` }], headers: { Accept: "*/*", Authorization: SIGN_IN },
      requestHeaders: { authorization: SIGN_IN }, requestHeadersText: `GET / HTTP/1.1\r\nAuthorization: ${SIGN_IN}\r\nAccept: */*\r\n` });
    const debuggee = Object.assign(new EventEmitter(), { sendCommand: (name: string) => Promise.resolve(report(name)) });
    const shown = new WebViewEngineGate(true).guard({ debugger: debuggee });
    const told: unknown[] = [];
    shown.debugger.on("message", (_event: unknown, _name: string, params: unknown) => told.push(params));

    for (const name of names) {
      debuggee.emit("message", {}, name, report(name));
      told.push(await shown.debugger.sendCommand(name));
    }

    Assert.isTrue(names.includes("Page.getNavigationHistory") && names.includes("Network.requestWillBeSentExtraInfo"), names.join(","));
    const clean = (name: string): object => ({ name, entries: [{ url: SHOWN, userTypedURL: SHOWN, title: `Panel at ${SHOWN} today` }], headers: { Accept: "*/*" }, requestHeaders: {},
      requestHeadersText: "GET / HTTP/1.1\r\nAccept: */*\r\n" });
    Assert.areEqual(JSON.stringify(names.flatMap(t => [clean(t), clean(t)])), JSON.stringify(told));
  }

  @TestMethod
  public async letsNothingOfThePackageReachThePagesOfTheEngineWithoutTheGate(): Promise<void> {
    const folder = join(WebViewEngineGateTests.PACKAGE, "src", "services");
    const made: string[] = [];
    const reached: string[] = [];
    for (const file of await readdir(folder)) {
      const source = await readFile(join(folder, file), "utf8");
      made.push(...[...source.matchAll(/(\S*)new ElectronWebView(?:Contents|Session)\(/g)].filter(t => !String(t[1]).endsWith("gate.guard(")).map(() => file));
      if (/\bwebContents\.(?:fromId|fromFrame|getAllWebContents|fromDevToolsTargetId)\(|\bsession\.fromPartition\(/.test(source))
        reached.push(file);
    }

    Assert.areEqual("", made.join(","));
    Assert.areEqual("electron-developer-tools-window.ts,electron-microphone.ts,electron-web-view-contents.ts,electron-web-view-engine.ts,electron-web-view-session.ts", reached.sort().join(","));
    Assert.areEqual("setWindowOpenHandler,onBeforeRequest,serveSavedPages,executeJavaScript,executeJavaScriptInIsolatedWorld,executeJavaScriptInMainFrame,executeJavaScriptInFrame,executeJavaScriptInNamedWorld",
      Resources.wholeEngineMembers.join(","));
  }

  @TestMethod
  @TestData("Digest username=\"person\"", false)
  @TestData("NTLM TlRMTVNT", false)
  @TestData("negotiate TlRMTVNT", false)
  @TestData("Bearer page-token", true)
  public async leavesOutTheHeaderThatSignsInButNotATokenOfThePage(value: string, isKept: boolean): Promise<void> {
    const text = `Authorization: ${value}\r\n`;
    const shown = new WebViewEngineGate(true).guard({ debugger: { sendCommand: () => Promise.resolve({ headers: { Authorization: value }, requestHeadersText: text }) } });

    const answer = await shown.debugger.sendCommand();

    Assert.areEqual(JSON.stringify({ headers: isKept ? { Authorization: value } : {}, requestHeadersText: isKept ? text : "" }), JSON.stringify(answer));
  }

  @TestMethod
  public async hidesLoginsInTheNamesTheListsAndTheTextsOfTheProtocol(): Promise<void> {
    const { SHOWN, SIGN_IN, WHOLE } = WebViewEngineGateTests;
    const kept = { name: "Authorization", value: "Bearer page-token" };
    const said = { byAddress: { [WHOLE]: { state: "first" }, [`${WHOLE}/own`]: "whole", [`${SHOWN}/own`]: "own", [`${WHOLE.replace("person", "other")}`]: "second" },
      requestHeaders: [{ name: "Accept", value: "*/*" }, { name: "authorization", value: SIGN_IN }, kept, null],
      requestHeadersText: `GET ${WHOLE} HTTP/1.1\r\nAuthorization: ${SIGN_IN}\r\nX-From: ${WHOLE}\r\n` };
    const debuggee = Object.assign(new EventEmitter(), { sendCommand: () => Promise.resolve(said) });
    const shown = new WebViewEngineGate(true).guard({ debugger: debuggee });
    const told: unknown[] = [];
    shown.debugger.on("message", (_event: unknown, _name: string, params: unknown) => told.push(params));

    debuggee.emit("message", {}, "CacheStorage.requestEntries", said);
    told.push(await shown.debugger.sendCommand());

    const clean = { byAddress: { [SHOWN]: { state: "first" }, [`${SHOWN}/own`]: "own" }, requestHeaders: [{ name: "Accept", value: "*/*" }, kept, null],
      requestHeadersText: `GET ${SHOWN} HTTP/1.1\r\nX-From: ${SHOWN}\r\n` };
    Assert.areEqual(JSON.stringify([clean, clean]), JSON.stringify(told));
  }

  @TestMethod
  public async hidesLoginsInEveryShapeATextOfTheProtocolCanHave(): Promise<void> {
    const { SHOWN, SIGN_IN, WHOLE } = WebViewEngineGateTests;
    const token = "Bearer page-token";
    const texts: readonly (readonly [string, (address: string, header: string) => unknown])[] = [
      ["value", t => t],
      ["text", t => `Panel at ${t} today`],
      ["key", t => ({ [t]: "state" })],
      ["key with a path", t => ({ [`GET ${t}/own`]: { size: 4 } })],
      ["header", (_t, u) => ({ Authorization: u })],
      ["header in small letters", (_t, u) => ({ authorization: u })],
      ["header with a list", (_t, u) => ({ Authorization: [u] })],
      ["named entry", (_t, u) => ({ name: "Authorization", value: u })],
      ["entry with other fields", (_t, u) => ({ size: 4, name: "authorization", value: u, isSent: true })],
      ["pair", (_t, u) => ["Authorization", u]],
      ["list of names and values", (_t, u) => ["Accept", "*/*", "authorization", u, "Host", "device.example"]],
      ["raw headers", (t, u) => `GET ${t} HTTP/1.1\r\nAuthorization: ${u}\r\nAccept: */*\r\n\r\n`],
      ["raw headers with short lines", (_t, u) => `accept: */*\nauthorization: ${u}`],
      ["raw header as a key", (_t, u) => ({ [`Authorization: ${u}`]: "state" })]
    ];
    const places: readonly (readonly [string, (value: unknown) => unknown])[] = [
      ["alone", t => t],
      ["field", t => ({ requestId: "1", anything: t })],
      ["list", t => [null, t, 4]],
      ["field of an entry", t => ({ entries: [{ item: { deeper: t } }] })],
      ["list in a list", t => ({ rows: [[t], [t]] })]
    ];
    const debuggee = Object.assign(new EventEmitter(), { sendCommand: (_name: string, said: unknown) => Promise.resolve(said) });
    const shown = new WebViewEngineGate(true).guard({ debugger: debuggee });
    const told: unknown[] = [];
    shown.debugger.on("message", (_event: unknown, _name: string, params: unknown) => told.push(params));
    const tellAsync = async (said: unknown): Promise<readonly string[]> => {
      told.length = 0;
      debuggee.emit("message", {}, "Network.requestWillBeSent", said);
      return [...told, await shown.debugger.sendCommand("Network.enable", said)].map(t => JSON.stringify(t));
    };
    const failed: string[] = [];
    const asked = { status: 401, headers: { "Access-Control-Allow-Headers": "Authorization", "WWW-Authenticate": "Basic realm=\"Garden\"" }, headersText: "HTTP/1.1 401 Unauthorized\r\nAccess-Control-Allow-Headers: Authorization\r\nWWW-Authenticate: Basic realm=\"Garden\"\r\n",
      list: [{ name: "Access-Control-Allow-Headers", value: "Authorization" }, { name: "WWW-Authenticate", value: "Basic realm=\"Garden\"" }] };

    for (const [place, put] of places)
      if ((await tellAsync(put(asked))).some(t => t !== JSON.stringify(put(asked))))
        failed.push(`a site's question for a sign-in, ${place}`);
    for (const [text, write] of texts)
      for (const [place, put] of places) {
        const held = await tellAsync(put(write(WHOLE, SIGN_IN)));
        const kept = await tellAsync(put(write(SHOWN, token)));
        if (held.length !== 2 || held.some(t => t.includes("word") || t.includes("cGVyc29u")) || kept.some(t => t !== JSON.stringify(put(write(SHOWN, token)))))
          failed.push(`${text}, ${place}: ${held.join(" ")} ${kept.join(" ")}`);
      }

    Assert.areEqual("", failed.join("\n"));
  }

  @TestMethod
  public givesTheEngineItsHeadersBackWhole(): void {
    const { SHOWN, SIGN_IN, WHOLE } = WebViewEngineGateTests;
    const details = { url: WHOLE, requestHeaders: { Authorization: SIGN_IN, "X-Page": WHOLE }, responseHeaders: { Location: [WHOLE] } };

    const shown = { ...new WebViewEngineGate(true).guard({ read: () => details }).read() };

    Assert.areEqual(JSON.stringify({ ...details, url: SHOWN }), JSON.stringify(shown));
    Assert.areEqual(WHOLE, details.url);
  }

  @TestMethod
  public async hidesLoginsInAnErrorOfTheEngine(): Promise<void> {
    const { SHOWN, WHOLE } = WebViewEngineGateTests;
    const shown = new WebViewEngineGate(true).guard({ loadAsync: () => Promise.reject(Object.assign(new Error(`ERR_FAILED (-2) loading '${WHOLE}'`), { url: WHOLE, errno: -2 })) });

    const thrown = await Assert.throwsAsync(() => shown.loadAsync(), Error);

    Assert.areEqual(`ERR_FAILED (-2) loading '${SHOWN}'`, thrown.message);
    Assert.areEqual(SHOWN, Reflect.get(thrown, "url"));
    Assert.areEqual(-2, Reflect.get(thrown, "errno"));
    Assert.isFalse(String(thrown.stack).includes("word"));
  }

  @TestMethod
  public async hidesLoginsInWhatTheEngineThrows(): Promise<void> {
    const { SHOWN, WHOLE } = WebViewEngineGateTests;
    const fail = (): never => {
      throw new Error(`No page at ${WHOLE}`);
    };
    const page = (): object => ({ frames: [{ get url(): string {
      return fail();
    } }] });
    const engine = { get title(): string {
      return fail();
    }, stop: fail, executeJavaScript: fail, readAsk: () => fail, executeJavaScriptInFrame: () => Promise.reject(new Error(`No page at ${WHOLE}`)), refuseAsync: () => Promise.reject(`No page at ${WHOLE}`), leaveAsync: () => Promise.reject(4),
      readPage: page, readPageAsync: () => Promise.resolve(page()), hear: (listener: (page: object) => void) => listener(page()) };
    const shown = new WebViewEngineGate(true).guard(engine);

    const thrown = [() => shown.title, () => shown.stop(), () => shown.executeJavaScript(), () => shown.readAsk()(), () => shown.readPage(), () => shown.hear(() => undefined)].map(t => Assert.throws(t, Error));
    const failed = await Assert.throwsAsync(() => shown.executeJavaScriptInFrame(), Error);
    const late = await Assert.throwsAsync(() => shown.readPageAsync(), Error);
    const reasons = await Promise.allSettled([shown.refuseAsync(), shown.leaveAsync()]);

    Assert.areEqual(Array.from({ length: 8 }, () => `No page at ${SHOWN}`).join("|"), [...thrown, failed, late].map(t => t.message).join("|"));
    Assert.isFalse([...thrown, failed, late].some(t => String(t.stack).includes("word")));
    Assert.areEqual(JSON.stringify([{ status: "rejected", reason: `No page at ${SHOWN}` }, { status: "rejected", reason: 4 }]), JSON.stringify(reasons));
  }

  @TestMethod
  public async showsAnObjectOfTheEngineAsOneAndWhatItsPageAnswersWhole(): Promise<void> {
    const { SHOWN, WHOLE } = WebViewEngineGateTests;
    const frame = new EngineFrame(WHOLE, new EngineFrame(WHOLE));
    const shown = new WebViewEngineGate(true).guard({ readFrame: () => frame, readBytes: () => Buffer.from(WHOLE), readNothing: () => null, onBeforeRequest: () => WHOLE });

    const [first, second] = [shown.readFrame(), shown.readFrame()];

    Assert.areEqual(first, second);
    Assert.areEqual(first.parent, second.parent);
    Assert.areEqual(`${SHOWN} ${SHOWN}`, `${first.url} ${String(first.parent?.url)}`);
    Assert.areEqual(`title ${WHOLE}`, await first.executeJavaScript("title"));
    Assert.areEqual(WHOLE, shown.readBytes().toString());
    Assert.isNull(shown.readNothing());
    Assert.areEqual(WHOLE, shown.onBeforeRequest());
  }

  @TestMethod
  public keepsAFieldTheEngineHidesFromLists(): void {
    const { SHOWN, WHOLE } = WebViewEngineGateTests;
    const engine = new EventEmitter();
    const told: { readonly frame: EngineFrame; readonly linkURL: string }[] = [];
    new WebViewEngineGate(true).guard(engine).on("context-menu", (params: { readonly frame: EngineFrame; readonly linkURL: string }) => told.push(params));

    engine.emit("context-menu", Object.defineProperty({ linkURL: WHOLE }, "frame", { get: () => new EngineFrame(WHOLE), enumerable: false }));

    Assert.areEqual(SHOWN, told[0]?.frame.url);
    Assert.areEqual(JSON.stringify([{ linkURL: SHOWN }]), JSON.stringify(told));
  }

  @TestMethod
  public leavesNoLoginInTheHistoryItReads(): void {
    const { SHOWN, WHOLE } = WebViewEngineGateTests;
    const pageState = Buffer.from(WHOLE, "utf16le").toString("base64");

    const history = new WebViewEngineGate(true).guard({ readHistory: () => new WebViewHistory([{ url: WHOLE, title: `At ${WHOLE}`, pageState }], 0) }).readHistory();

    Assert.areEqual(JSON.stringify([{ url: SHOWN, title: `At ${SHOWN}` }]), JSON.stringify(history.entries));
  }

  @TestMethod
  public givesTheEngineWhatTheHostAnswersAndForgetsAListenerItRemoves(): void {
    const { SHOWN, WHOLE } = WebViewEngineGateTests;
    const engine = new EventEmitter();
    const shown = new WebViewEngineGate(true).guard(engine);
    const [told, answers]: [string[], string[]] = [[], []];
    const listener = (address: string, answer: (address: string, next: (address: string) => void) => string): number => told.push(address, answer(WHOLE, t => told.push(t)));
    const answer = (address: string, next: (address: string) => void): string => {
      answers.push(address);
      next(WHOLE);
      return WHOLE;
    };

    shown.on("asked", listener);
    engine.emit("asked", WHOLE, answer);
    shown.removeListener("asked", listener);
    engine.emit("asked", WHOLE, answer);

    Assert.areEqual(WHOLE, answers.join(","));
    Assert.areEqual([SHOWN, SHOWN, SHOWN].join(","), told.join(","));
  }

  @TestMethod
  public passesEverythingOnInAnAppWithAgents(): void {
    const { SHOWN, WHOLE } = WebViewEngineGateTests;
    const engine = { getURL: () => WHOLE };

    Assert.areEqual(engine, new WebViewEngineGate(false).guard(engine));
    Assert.areEqual(WHOLE, new WebViewEngineGate(false).hide(WHOLE));
    Assert.areEqual(SHOWN, new WebViewEngineGate(true).hide(WHOLE));
  }

  private static async readMembersAsync(file: string): Promise<readonly string[]> {
    const source = await readFile(join(WebViewEngineGateTests.PACKAGE, "src", "interfaces", file), "utf8");
    return [...new Set([...source.matchAll(/^ {2}(\w+)\??\(/gm)].map(t => String(t[1])))];
  }

  private static async readEventsAsync(): Promise<readonly string[]> {
    const sources = await Promise.all(["i-web-view-contents.ts", "i-web-view-session.ts", "i-web-view-debugger.ts"].map(t => readFile(join(WebViewEngineGateTests.PACKAGE, "src", "interfaces", t), "utf8")));
    const names = sources.flatMap(t => [...t.matchAll(/\(event: ((?:"[^"]+"(?: \| )?)+)/g)]).flatMap(t => [...String(t[1]).matchAll(/"([^"]+)"/g)]).map(t => String(t[1]));
    return [...new Set(names)];
  }
}
