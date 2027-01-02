/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { Socket } from "node:net";
import { crc32, deflateSync } from "node:zlib";

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";
import type { Locator, Page } from "@playwright/test";

import { BuildVariantFixture } from "./fixtures/build-variant.fixture.ts";
import { ClockWorkFixture } from "./fixtures/clock-work.fixture.ts";
import { CommandSearchFixture } from "./fixtures/command-search.fixture.ts";
import { CutServerFixture } from "./fixtures/cut-server.fixture.ts";
import { FramedPage } from "./fixtures/framed-page.ts";
import { FullScreenCommand } from "./fixtures/full-screen-command.ts";
import { FullScreenExitFixture } from "./fixtures/full-screen-exit.fixture.ts";
import { HeldLoadFixture } from "./fixtures/held-load.fixture.ts";
import { KeyOrderFixture } from "./fixtures/key-order.fixture.ts";
import type { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { MarkedServerFixture } from "./fixtures/marked-server.fixture.ts";
import { MediaFixture } from "./fixtures/media.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";
import { PressRecordFixture } from "./fixtures/press-record.fixture.ts";
import { TabDragFixture } from "./fixtures/tab-drag.fixture.ts";
import { ViewPressFixture } from "./fixtures/view-press.fixture.ts";
import { WebViewLookFixture } from "./fixtures/web-view-look.fixture.ts";
import { WindowModeFixture } from "./fixtures/window-mode.fixture.ts";

interface IScreenPlace {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface IWindowFill {
  readonly isFull: boolean;
  readonly isMaximized: boolean;
  readonly bounds: IScreenPlace;
  readonly display: IScreenPlace;
}

const host = "127.0.0.1";
const titles = new Map([["/first", "First page"], ["/second", "Second page"], ["/b", "Page b"], ["/k", "Page k"], ["/k/k", "Page k"], ["/k/K", "Page k"]]);
const iconRequests: string[] = [];
const filterRequests: string[] = [];
const privacyRequests: string[] = [];
const privacySockets: Map<Socket, Set<string>> = new Map();
const filteredPage = "<!doctype html><title>Filtered</title><style>#ad { display: block !important; }</style><script>globalThis.seen = String(globalThis.fixed);</script><p id=\"ad\">Ad</p><p id=\"text\">Text</p><script src=\"/ads/unwanted.js\" onerror=\"globalThis.failed = true\"></script><script src=\"/wanted.js\"></script><iframe src=\"/filtered-frame\"></iframe>";
const filteredScript = "globalThis.seen === undefined ? null : [String(globalThis.seen), String(globalThis.failed === true), (globalThis.loaded ?? []).join(\" \"), getComputedStyle(document.getElementById(\"ad\")).display, getComputedStyle(document.getElementById(\"text\")).display, String(frames[0].seen)]";
const completeTitleScript = "document.readyState === \"complete\" ? document.title : null";
const reboundName = "rebound.invalid";
const proxiedRequests: string[] = [];
const heldResponses: ServerResponse[] = [];
const framesPage = "<!doctype html><title>Loading</title><body style=\"margin:0\"><a id=\"l\" style=\"display:block;height:60px\">Frames</a><script>document.getElementById(\"l\").href = new URLSearchParams(location.search).get(\"to\") ?? \"/first\"; let seen = []; let kind = performance.getEntriesByType(\"navigation\")[0].type; const look = () => { seen.push(devicePixelRatio); if (seen.length < 12) requestAnimationFrame(look); else document.title = `${location.hostname} ${kind} ${JSON.stringify(seen)}`; }; requestAnimationFrame(look); addEventListener(\"pageshow\", e => { if (e.persisted) { seen = []; kind = \"back_forward\"; requestAnimationFrame(look); } });</script></body>";
const accessPage = "<!doctype html><title>Loading</title><p>Access</p><script>const keys = []; new PerformanceObserver((list, observer) => { if (list.getEntriesByName(\"first-contentful-paint\").length > 0) { observer.disconnect(); document.title = \"Access\"; } }).observe({ type: \"paint\", buffered: true }); addEventListener(\"keydown\", event => { if (!event.altKey || event.key === \"Alt\") return; keys.push(event.code); if (event.code === \"KeyE\") event.preventDefault(); document.title = [\"Access\", ...keys].join(\" \"); });</script>";
const keysPage = "<!doctype html><title>Loading</title><p>Keys</p><script>const keys = []; new PerformanceObserver((list, observer) => { if (list.getEntriesByName(\"first-contentful-paint\").length > 0) { observer.disconnect(); document.title = \"Keys\"; } }).observe({ type: \"paint\", buffered: true }); addEventListener(\"keydown\", event => { keys.push(event.key); document.title = [\"Keys\", ...keys].join(\" \"); });</script>";
const clipboardKeys: readonly (readonly [string, string, number])[] = [
  ["v", "KeyV", 2], ["V", "KeyV", 10], ["v", "KeyV", 4], ["c", "KeyC", 2], ["c", "KeyC", 4], ["x", "KeyX", 2], ["x", "KeyX", 4], ["Insert", "Insert", 8], ["Insert", "Insert", 2], ["Delete", "Delete", 8]
];
const typePage = "<!doctype html><title>Loading</title><p>Type</p><input><script>const field = document.querySelector(\"input\"); const keys = []; let painted = false; let typed = false; let blurs = 0; const show = () => { if (painted) document.title = [\"Type\", field.value, ...keys, blurs].join(\" \").trim(); }; new PerformanceObserver((list, observer) => { if (list.getEntriesByName(\"first-contentful-paint\").length > 0) { observer.disconnect(); painted = true; show(); } }).observe({ type: \"paint\", buffered: true }); field.addEventListener(\"input\", () => { typed = true; show(); }); field.addEventListener(\"blur\", () => { blurs += typed ? 1 : 0; show(); }); addEventListener(\"keydown\", event => { keys.push(event.key); show(); }); field.focus();</script>";
const slowKeyPage = "<!doctype html><title>Loading</title><body style=\"margin:0\"><input style=\"position:absolute;left:10px;top:10px;width:150px;height:30px\"><p style=\"position:absolute;left:200px;top:10px;margin:0\">Slow keys</p><script>globalThis.heard = []; globalThis.handledAt = 0; for (const type of [\"keydown\", \"keypress\", \"keyup\", \"beforeinput\", \"input\", \"focus\", \"blur\"]) addEventListener(type, event => { heard.push(event.key === undefined ? type : `${type} ${event.key}`); if (type === \"keydown\") { const end = Date.now() + 500; while (Date.now() < end); } if (type === \"keyup\") handledAt = Date.now(); }, true); new PerformanceObserver((list, observer) => { if (list.getEntriesByName(\"first-contentful-paint\").length > 0) { observer.disconnect(); document.title = \"Slow keys\"; } }).observe({ type: \"paint\", buffered: true });</script></body>";
const formPage = "<!doctype html><title>Form</title><body style=\"margin:0\"><input style=\"position:fixed;top:0\"><div style=\"height:5000px\"></div><script>const field = document.querySelector(\"input\"); field.focus();</script></body>";
const manualFormPage = formPage.replace("<script>", "<script>history.scrollRestoration = \"manual\"; ");
const formScript = "[document.querySelector(\"input\").value, Math.round(scrollY), globalThis.kept === true]";
const focusPage = "<!doctype html><title>Loading</title><body style=\"margin:0\"><input id=\"first\" style=\"position:absolute;left:10px;top:10px;width:150px;height:30px\"><input id=\"second\" style=\"position:absolute;left:200px;top:10px;width:150px;height:30px\"><p style=\"position:absolute;left:400px;top:10px;margin:0\">Focus</p><a href=\"/focus?linked\" style=\"position:absolute;left:10px;top:60px;width:150px;height:30px;display:block\">Next</a><script>const first = document.getElementById(\"first\"); const second = document.getElementById(\"second\"); const keys = []; let painted = false; let blurs = 0; const show = () => { if (painted) document.title = [\"Focus\", first.value || \"-\", second.value || \"-\", document.activeElement?.id || \"-\", blurs, ...keys].join(\" \"); }; new PerformanceObserver((list, observer) => { if (list.getEntriesByName(\"first-contentful-paint\").length > 0) { observer.disconnect(); painted = true; show(); } }).observe({ type: \"paint\", buffered: true }); for (const field of [first, second]) { field.addEventListener(\"input\", show); field.addEventListener(\"focus\", show); } addEventListener(\"blur\", () => { blurs += 1; show(); }); addEventListener(\"keydown\", event => { keys.push(event.key); show(); });</script></body>";
const fieldPage = `<!doctype html><title>Field</title><body style="margin:0"><input style="position:fixed;inset:0;box-sizing:border-box;width:100%;height:100%"><script>globalThis.pressed = false; globalThis.blurs = 0; addEventListener("mousedown", event => { if (event.isTrusted) globalThis.pressed = true; }, true); addEventListener("blur", event => { if (event.isTrusted && globalThis.pressed) globalThis.blurs += 1; }, true); ${PressRecordFixture.pageScript}</script></body>`;
const clicksPage ="<!doctype html><title>Clicks 0</title><body style=\"margin:0;height:100vh\"><script>let clicks = 0; addEventListener(\"mousedown\", () => { clicks += 1; document.title = `Clicks ${clicks}`; });</script></body>";
const pressedPage = "<!doctype html><title>Loading</title><body style=\"margin:0;height:100vh\"><p style=\"margin:0;font:20px/40px monospace\">one two three four five</p><script>globalThis.got = []; for (const type of [\"mousedown\", \"mouseup\", \"click\", \"auxclick\", \"dblclick\", \"contextmenu\"]) addEventListener(type, event => { globalThis.got.push(`${type} ${event.clientX},${event.clientY}`); if (type === \"contextmenu\") event.preventDefault(); }); new PerformanceObserver((list, observer) => { if (list.getEntriesByName(\"first-contentful-paint\").length > 0) { observer.disconnect(); document.title = \"Pressed\"; } }).observe({ type: \"paint\", buffered: true });</script></body>";
const linksPage = "<!doctype html><title>Loading</title><body style=\"margin:0;display:flex\"><a id=\"l\" href=\"/first\" style=\"width:50px;height:50px\">L</a><div id=\"d\" style=\"width:50px;height:50px\">D</div><a id=\"p\" href=\"/second\" style=\"width:50px;height:50px\">P</a><script>const d = document.getElementById(\"d\"); const p = document.getElementById(\"p\"); d.addEventListener(\"mousedown\", e => { if (e.button === 1) e.preventDefault(); }); d.addEventListener(\"auxclick\", e => { if (e.button === 1) window.open(\"/a\"); }); for (const type of [\"auxclick\", \"click\"]) p.addEventListener(type, e => { e.preventDefault(); window.open(p.href); }); new PerformanceObserver((list, observer) => { if (list.getEntriesByName(\"first-contentful-paint\").length > 0) { observer.disconnect(); document.title = \"Links\"; } }).observe({ type: \"paint\", buffered: true });</script></body>";
const pressPage = "<!doctype html><title>Loading</title><body style=\"margin:0\"><div id=\"d\" style=\"width:200px;height:100px\">D</div><script>const d = document.getElementById(\"d\"); d.addEventListener(\"pointerdown\", e => { if (e.button === 1) { e.preventDefault(); window.open(\"/a\"); window.open(\"/b\"); } else if (e.pointerType === \"mouse\" && e.button === 0) window.open(\"/r\"); }); addEventListener(\"touchend\", () => window.open(\"/t\")); addEventListener(\"keydown\", e => window.open(\"/k/\" + e.key)); new PerformanceObserver((list, observer) => { if (list.getEntriesByName(\"first-contentful-paint\").length > 0) { observer.disconnect(); document.title = \"Presses\"; } }).observe({ type: \"paint\", buffered: true });</script></body>";
const fullScreenPage = "<!doctype html><title>Loading</title><body style=\"margin:0\"><div id=\"v\" style=\"width:200px;height:100px\">Play</div><script>const v = document.getElementById(\"v\"); let changes = 0; v.addEventListener(\"click\", () => void v.requestFullscreen()); document.addEventListener(\"fullscreenchange\", () => { changes += 1; document.title = `${document.fullscreenElement === null ? \"Windowed\" : \"Full\"} ${changes}`; }); new PerformanceObserver((list, observer) => { if (list.getEntriesByName(\"first-contentful-paint\").length > 0) { observer.disconnect(); document.title = \"Windowed 0\"; } }).observe({ type: \"paint\", buffered: true });</script></body>";
const framePage = "<!doctype html><title>Frame</title><p>Frame</p><script>globalThis.isLive = true; navigation.addEventListener(\"navigate\", event => parent.postMessage(event.destination.url, \"*\")); addEventListener(\"message\", event => { location.href = event.data; });</script>";
const linkFramePage = "<!doctype html><title>Out</title><body style=\"margin:0\"><a href=\"/first\" style=\"display:block;font-size:40px;width:200px;height:60px\">Out</a><svg style=\"position:absolute;left:200px;top:0;width:100px;height:60px\"><a href=\"drawn\"><rect width=\"100\" height=\"60\" /></a></svg><script>addEventListener(\"pointermove\", () => { globalThis.isPointed = true; });</script></body>";
const pressFramePage = "<!doctype html><title>Pressed</title><body style=\"margin:0\"><div id=\"d\" style=\"width:300px;height:150px\">D</div><script>addEventListener(\"pointermove\", () => { globalThis.isPointed = true; }); document.getElementById(\"d\").addEventListener(\"pointerdown\", e => { if (e.button === 1) { e.preventDefault(); window.open(\"/a\"); window.open(\"/b\"); } });</script></body>";
const keyFramePage = "<!doctype html><title>Keyed</title><body style=\"margin:0\"><input id=\"f\" style=\"width:300px;height:150px\"><script>addEventListener(\"pointermove\", () => { globalThis.isPointed = true; }); addEventListener(\"keydown\", () => window.open(\"/k\"));</script></body>";
const signInOpenerPage = "<!doctype html><title>Loading</title><body style=\"margin:0\"><div id=\"d\" style=\"width:200px;height:100px\">D</div><script>addEventListener(\"message\", event => { if (event.source === globalThis.popUp) globalThis.answer = event.data; }); document.getElementById(\"d\").addEventListener(\"click\", () => { globalThis.popUp = window.open(\"/sign-in\", \"sign-in\", \"popup,width=480,height=600\"); }); new PerformanceObserver((list, observer) => { if (list.getEntriesByName(\"first-contentful-paint\").length > 0) { observer.disconnect(); document.title = \"Sign-in opener\"; } }).observe({ type: \"paint\", buffered: true });</script></body>";
const filteredSignInOpenerPage = signInOpenerPage.replace("/sign-in", "/filtered-sign-in?id=1&fbclid=1");
const filteredSignInPage = `${filteredPage.replace("</title>", "</title><script>globalThis.early = [String(globalThis.guarded), String(navigator.globalPrivacyControl)];</script>")}<script>addEventListener("message", event => { if (event.source === window.opener && event.data === "done") window.close(); }); const tell = () => { const shown = [...${filteredScript}, ...globalThis.early]; window.opener.postMessage(shown, "*"); if (shown[3] !== "none") requestAnimationFrame(tell); }; addEventListener("load", tell);</script>`;
const signInPage = "<!doctype html><title>Provider sign-in</title><p>Sign in</p><script>addEventListener(\"message\", event => { if (event.source === window.opener && event.data === \"done\") window.close(); }); window.opener.postMessage({ require: typeof require, process: typeof process, bridge: typeof desktop, names: Object.getOwnPropertyNames(window) }, \"*\");</script>";
const leakingPage = "<!doctype html><title>Leaking</title><p>Signed in</p><script>addEventListener(\"message\", event => { if (event.source === window.opener && event.data === \"done\") window.close(); }); window.opener.postMessage(\"lost\", \"https://wrong.example\"); try { window.opener.console.error(`Signed in at ${location.href}`); window.opener.eval(\"Promise.reject(new Error('Signed in'))\"); } catch { } window.opener.postMessage(\"told\", \"*\");</script>";
const holdingPage = "<!doctype html><title>Holding</title><p>Stay</p><script>addEventListener(\"beforeunload\", event => event.preventDefault()); addEventListener(\"mousedown\", () => { globalThis.isPressed = true; }); window.opener.postMessage(\"shown\", \"*\");</script>";
const openerPage = "<!doctype html><title>Loading</title><a href=\"/first\" target=\"_blank\" style=\"display:block;font-size:40px\">First</a><script>new PerformanceObserver((list, observer) => { if (list.getEntriesByName(\"first-contentful-paint\").length > 0) { observer.disconnect(); document.title = \"Opener\"; } }).observe({ type: \"paint\", buffered: true });</script>";
const paintedScript = "new Promise(resolve => new PerformanceObserver((list, observer) => { if (list.getEntriesByName(\"first-contentful-paint\").length > 0) { observer.disconnect(); resolve(); } }).observe({ type: \"paint\", buffered: true }))";
const linkPaintedScript = "new Promise(resolve => new PerformanceObserver((list, observer) => { if (list.getEntries().some(t => t.identifier === \"link\")) { observer.disconnect(); resolve(); } }).observe({ type: \"element\", buffered: true }))";

interface IPopUpRequest {
  readonly url: string;
  readonly features?: string;
  readonly isBusy?: boolean;
  readonly isFramed?: boolean;
}

class PastInput {
  public readonly isWindows: boolean;
  public readonly type: "mouseDown" | "mouseUp" | "mouseMove";
  public readonly x: number;
  public readonly y: number;
  public readonly button: "left" | "right";
  public readonly clickCount: number;

  public constructor(isWindows: boolean, type: "mouseDown" | "mouseUp" | "mouseMove", x: number, y: number, button: "left" | "right" = "left", clickCount: number = 1) {
    this.isWindows = isWindows;
    this.type = type;
    this.x = x;
    this.y = y;
    this.button = button;
    this.clickCount = clickCount;
  }
}

function popUpOpenerPath(request: IPopUpRequest): string {
  return `/pop-up-opener?${encodeURIComponent(JSON.stringify(request))}`;
}

function popUpOpenerPage(request: IPopUpRequest, port: number): string {
  const painted = signInOpenerPage.slice(signInOpenerPage.indexOf("new PerformanceObserver"));
  if (request.isFramed === true)
    return `<!doctype html><title>Loading</title><body style="margin:0"><iframe src="http://localhost:${port}${popUpOpenerPath({ ...request, isFramed: false })}" style="display:block;border:0;width:300px;height:200px"></iframe><p>Framed</p><script>addEventListener("message", event => { globalThis.answer = event.data; }); ${painted}`;
  const busy = request.isBusy === true ? "const end = performance.now() + 400; while (performance.now() < end);" : String.empty;
  return `<!doctype html><title>Loading</title><body style="margin:0"><div id="d" style="width:200px;height:100px">D</div><script>addEventListener("message", event => { if (event.source !== globalThis.popUp) return; globalThis.answer = event.data; if (parent !== window) parent.postMessage(event.data, "*"); }); addEventListener("pointermove", () => { globalThis.isPointed = true; }); document.getElementById("d").addEventListener("click", () => { globalThis.popUp = window.open(${JSON.stringify(request.url)}, "sign-in", ${JSON.stringify(request.features ?? "popup,width=480,height=600")}); ${busy} }); ${painted}`;
}

function png(side: number): Buffer {
  const chunk = (type: string, data: Buffer): Buffer => {
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const check = Buffer.alloc(4);
    check.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, check]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(side, 0);
  header.writeUInt32BE(side, 4);
  header.writeUInt8(8, 8);
  header.writeUInt8(2, 9);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", header), chunk("IDAT", deflateSync(Buffer.alloc((side * 3 + 1) * side))), chunk("IEND", Buffer.alloc(0))]);
}

function ico(): Buffer {
  const image = Buffer.alloc(48);
  image.writeUInt32LE(40, 0);
  image.writeInt32LE(1, 4);
  image.writeInt32LE(2, 8);
  image.writeUInt16LE(1, 12);
  image.writeUInt16LE(32, 14);
  image.writeUInt32LE(0xff3366cc, 40);
  const header = Buffer.alloc(22);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  header.writeUInt8(1, 6);
  header.writeUInt8(1, 7);
  header.writeUInt16LE(1, 10);
  header.writeUInt16LE(32, 12);
  header.writeUInt32LE(image.length, 14);
  header.writeUInt32LE(header.length, 18);
  return Buffer.concat([header, image]);
}

function iconPage(title: string, ...icons: string[]): string {
  return `<!doctype html><title>${title}</title>${icons.map(t => `<link rel="icon" href="${t}">`).join(String.empty)}<p>${title}</p>`;
}

function readIconSizeAsync(window: Page): Promise<string> {
  return view(window, 0).evaluate(async element => {
    const image = new Image();
    image.src = element.getAttribute("data-icon") ?? String.empty;
    await image.decode();
    return `${image.naturalWidth}x${image.naturalHeight}`;
  });
}

function view(window: Page, index: number): Locator {
  return window.locator(`[data-fixture-content=pages-view-${index}]`);
}

function requestAsync(window: Page, method: string, payload: unknown): Promise<unknown> {
  return PageBridgeFixture.payloadAsync(window, method, payload);
}

async function eventsAsync(window: Page): Promise<string[]> {
  const events = await requestAsync(window, "pages.events", null);
  return Array.isArray(events) ? events.filter(Object.isString) : [];
}

async function reportsAsync(window: Page): Promise<string[]> {
  const reports = await requestAsync(window, "pages.reports", null);
  return Array.isArray(reports) ? reports.filter(Object.isString) : [];
}

async function refusalsAsync(window: Page): Promise<string[]> {
  const refusals = await requestAsync(window, "pages.refusals", null);
  return Array.isArray(refusals) ? refusals.filter(Object.isString) : [];
}

async function windowsAsync(window: Page): Promise<string[]> {
  const windows = await requestAsync(window, "pages.windows", null);
  return Array.isArray(windows) ? windows.filter(Object.isString) : [];
}

async function listAsync(window: Page): Promise<JsonReader[]> {
  const views = await requestAsync(window, "pages.list", null);
  return Array.isArray(views) ? views.map(t => JsonReader.fromValue(t)) : [];
}

function readPlacesAsync(window: Page): Promise<unknown> {
  return window.evaluate(() => [...document.querySelectorAll("webview")].map(t => {
    const rect = t.getBoundingClientRect();
    return [t.checkVisibility({ opacityProperty: true, visibilityProperty: true }), { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) }];
  }));
}

function pressAsTabShowsAsync(mainProcess: MainProcessFixture, tabX: number, tabY: number, x: number, y: number): Promise<void> {
  return mainProcess.application.evaluate(async ({ BrowserWindow }, [left, top, pageX, pageY]) => {
    const [window] = BrowserWindow.getAllWindows();
    const shell = window?.webContents;
    const bounds = window?.getContentBounds();
    if (shell === undefined || bounds === undefined)
      throw new Error("The window has no page.");
    for (const type of ["mouseDown", "mouseUp"] as const)
      shell.sendInputEvent({ type, x: left, y: top, globalX: bounds.x + left, globalY: bounds.y + top, button: "left", clickCount: 1 });
    while (await shell.executeJavaScript("document.querySelector(\"webview\")?.checkVisibility({ visibilityProperty: true }) === true") !== true)
      continue;
    for (const type of ["mouseDown", "mouseUp"] as const)
      shell.sendInputEvent({ type, x: pageX, y: pageY, globalX: bounds.x + pageX, globalY: bounds.y + pageY, button: "left", clickCount: 1 });
  }, [tabX, tabY, x, y] as const);
}

function zoomFirstViewAsync(mainProcess: MainProcessFixture, factor: number): Promise<void> {
  return mainProcess.application.evaluate(({ webContents }, zoom) => {
    webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[0]?.setZoomFactor(zoom);
  }, factor);
}

function inputPastTheWindowAsync(mainProcess: MainProcessFixture, windowX: number, windowY: number, inputs: readonly PastInput[], frameX: number, frameY: number, moved: number): Promise<void> {
  return mainProcess.application.evaluate(({ BrowserWindow, webContents }, [left, top, sent, originX, originY, shift]) => {
    const [window] = BrowserWindow.getAllWindows();
    const shell = window?.webContents;
    const [guest] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    const bounds = window?.getContentBounds();
    if (shell === undefined || guest === undefined || bounds === undefined)
      throw new Error("The window has no page or no view.");
    shell.executeJavaScript(`(() => { const until = performance.now() + 300; while (performance.now() < until) continue; Object.assign(document.querySelector("webview").style, { position: "relative", left: "${String(shift)}px" }); })()`).catch((error: unknown) => console.error(error));
    for (const input of sent) {
      const { type, button, clickCount } = input;
      const at = { type, button, clickCount, globalX: bounds.x + left + input.x, globalY: bounds.y + top + input.y };
      if (input.isWindows)
        shell.sendInputEvent({ ...at, x: left + input.x, y: top + input.y });
      else
        guest.sendInputEvent({ ...at, x: input.x - originX, y: input.y - originY, modifiers: type === "mouseMove" ? ["leftbuttondown"] : [] });
    }
  }, [windowX, windowY, inputs, frameX, frameY, moved] as const);
}

function holdAnswersAsync(mainProcess: MainProcessFixture): Promise<void> {
  return mainProcess.application.evaluate(({ BrowserWindow }) => {
    const shell = BrowserWindow.getAllWindows()[0]?.webContents;
    if (shell === undefined)
      throw new Error("The window has no page.");
    const { promise, resolve } = Promise.withResolvers<void>();
    const run = shell.executeJavaScript.bind(shell);
    shell.executeJavaScript = (code: string): Promise<unknown> => promise.then(() => run(code));
    Object.assign(globalThis, { letAnswersGo: (): void => {
      shell.executeJavaScript = run;
      resolve();
    } });
  });
}

function holdSentReleaseAsync(mainProcess: MainProcessFixture): Promise<void> {
  return mainProcess.application.evaluate(({ webContents }) => {
    const [guest] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    if (guest === undefined)
      throw new Error("The window has no view.");
    const { promise, resolve } = Promise.withResolvers<void>();
    const send = guest.debugger.sendCommand.bind(guest.debugger);
    Object.assign(globalThis, { isReleaseHeld: false, letReleaseGo: resolve });
    guest.debugger.sendCommand = async (method, params, session): Promise<unknown> => {
      if (method === "Input.dispatchMouseEvent" && Reflect.get(Object(params), "type") === "mouseReleased") {
        guest.debugger.sendCommand = send;
        Object.assign(globalThis, { isReleaseHeld: true });
        await promise;
      }
      return await send(method, params, session);
    };
  });
}

function letAnswersGoAsync(mainProcess: MainProcessFixture): Promise<void> {
  return mainProcess.application.evaluate(() => {
    const letGo: unknown = Reflect.get(globalThis, "letAnswersGo");
    if (typeof letGo === "function")
      letGo();
  });
}

function scrollFirstViewAsync(mainProcess: MainProcessFixture, distance: number): Promise<void> {
  return mainProcess.application.evaluate(({ webContents }, deltaY) => {
    const [guest] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    guest?.sendInputEvent({ type: "mouseWheel", x: 8, y: 20, deltaX: 0, deltaY: -deltaY, wheelTicksX: 0, wheelTicksY: 0, hasPreciseScrollingDeltas: true, canScroll: true });
  }, distance);
}

function readViewIdsAsync(mainProcess: MainProcessFixture): Promise<number[]> {
  return mainProcess.application.evaluate(({ webContents }) => webContents.getAllWebContents().filter(t => t.getType() === "webview").map(t => t.id).sort((a, b) => a - b));
}

function readViewBoxAsync(window: Page): Promise<{ x: number; y: number; width: number; height: number } | null> {
  return window.evaluate(() => {
    const first = document.querySelector("webview");
    if (first === null)
      return null;
    const rect = first.getBoundingClientRect();
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
  });
}

function detachFirstDebuggerAsync(mainProcess: MainProcessFixture): Promise<boolean> {
  return mainProcess.application.evaluate(({ webContents }) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    if (first === undefined)
      return false;
    first.debugger.detach();
    return true;
  });
}

function focusFirstViewAsync(mainProcess: MainProcessFixture): Promise<boolean> {
  return mainProcess.application.evaluate(async ({ app, webContents }) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    if (first === undefined)
      return false;
    app.focus({ steal: true });
    first.focus();
    return first.isFocused() && await first.executeJavaScript("document.hasFocus()") === true;
  });
}

async function pressInFirstViewAsync(mainProcess: MainProcessFixture, keyCode: string, modifiers: readonly ("control" | "meta" | "shift" | "alt" | "isautorepeat")[] = []): Promise<void> {
  await expect.poll(() => focusFirstViewAsync(mainProcess)).toBe(true);
  expect(await mainProcess.application.evaluate(({ webContents }, [key, held]) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    if (first === undefined)
      return false;
    for (const type of ["keyDown", "keyUp"] as const)
      first.sendInputEvent({ type, keyCode: key, modifiers: [...held] });
    return true;
  }, [keyCode, modifiers] as const)).toBe(true);
}

function readZoomsAsync(mainProcess: MainProcessFixture): Promise<number[]> {
  return mainProcess.application.evaluate(({ webContents }) =>
    webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id).map(t => Math.round(t.getZoomFactor() * 100) / 100));
}

function goBackInFirstViewAsync(mainProcess: MainProcessFixture): Promise<void> {
  return mainProcess.application.evaluate(({ webContents }) =>
    webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[0]?.navigationHistory.goBack());
}

function isFirstViewLoadingAsync(mainProcess: MainProcessFixture): Promise<boolean | null> {
  return mainProcess.application.evaluate(({ webContents }) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    return first === undefined ? null : first.isLoading();
  });
}

function crashFirstViewAsync(mainProcess: MainProcessFixture): Promise<boolean> {
  return mainProcess.application.evaluate(({ webContents }) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    if (first === undefined)
      return false;
    first.forcefullyCrashRenderer();
    return true;
  });
}

function holdClockAsync(mainProcess: MainProcessFixture, isHeld: boolean, aheadMilliseconds = 2000): Promise<void> {
  return mainProcess.application.evaluate((_, [held, ahead]) => {
    if (!held) {
      if (globalThis.nativePerformanceNow !== undefined)
        performance.now = globalThis.nativePerformanceNow;
      return;
    }
    globalThis.nativePerformanceNow ??= performance.now.bind(performance);
    const at = globalThis.nativePerformanceNow() + ahead;
    performance.now = (): number => at;
  }, [isHeld, aheadMilliseconds] as const);
}

function runInFirstViewAsync(mainProcess: MainProcessFixture, script: string): Promise<boolean> {
  return mainProcess.application.evaluate(async ({ webContents }, code) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    if (first === undefined)
      return false;
    await first.executeJavaScript(code);
    return true;
  }, script);
}

async function enterOnFirstViewElementAsync(mainProcess: MainProcessFixture, id: string): Promise<void> {
  await expect.poll(() => focusFirstViewAsync(mainProcess)).toBe(true);
  expect(await runInFirstViewAsync(mainProcess, `void document.getElementById(${JSON.stringify(id)}).addEventListener("keydown", event => { if (event.key === "Enter") globalThis.noldovaEnters = (globalThis.noldovaEnters ?? 0) + 1; }, { once: true })`)).toBe(true);
  expect(await runInFirstViewAsync(mainProcess, `void (globalThis.noldovaEnters = 0, document.getElementById(${JSON.stringify(id)}).focus())`)).toBe(true);
  await expect.poll(() => readFirstViewAsync(mainProcess, "document.activeElement?.id")).toBe(id);
  expect(await runInFirstViewAsync(mainProcess, paintedScript)).toBe(true);
  expect(await mainProcess.application.evaluate(({ webContents }) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    if (first === undefined)
      return false;
    for (const type of ["keyDown", "char", "keyUp"] as const)
      first.sendInputEvent({ type, keyCode: "Enter" });
    return true;
  })).toBe(true);
  await expect.poll(() => readFirstViewAsync(mainProcess, "globalThis.noldovaEnters")).toBe(1);
}

function runInFirstViewLinkWorldAsync(mainProcess: MainProcessFixture, script: string): Promise<boolean> {
  return mainProcess.application.evaluate(async ({ webContents }, code) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    if (first === undefined)
      return false;
    const tree = await first.debugger.sendCommand("Page.getFrameTree", {});
    const world = await first.debugger.sendCommand("Page.createIsolatedWorld", { frameId: tree.frameTree.frame.id, worldName: "noldova.linkRecord" });
    await first.debugger.sendCommand("Runtime.evaluate", { contextId: world.executionContextId, expression: code });
    return true;
  }, script);
}

function runInViewAtAsync(mainProcess: MainProcessFixture, url: string, script: string): Promise<unknown> {
  return mainProcess.application.evaluate(({ webContents }, [address, code]) => {
    const guest = webContents.getAllWebContents().find(t => t.getType() === "webview" && t.getURL() === address);
    return guest === undefined ? null : guest.executeJavaScript(code).catch(() => null);
  }, [url, script] as const);
}

function holdsPageStateAsync(mainProcess: MainProcessFixture, url: string, text: string): Promise<boolean> {
  return mainProcess.application.evaluate(({ webContents }, [address, typed]) => {
    const guest = webContents.getAllWebContents().find(t => t.getType() === "webview" && t.getURL() === address);
    if (guest === undefined)
      return false;
    const state = guest.navigationHistory.getAllEntries()[guest.navigationHistory.getActiveIndex()]?.pageState;
    return typeof state === "string" && Buffer.from(state, "base64").includes(Buffer.from(typed, "utf16le"));
  }, [url, text] as const);
}

function readFirstViewAsync(mainProcess: MainProcessFixture, script: string): Promise<unknown> {
  return mainProcess.application.evaluate(({ webContents }, code) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    return first === undefined ? null : first.executeJavaScript(code);
  }, script);
}

async function readWorkerAddressesAsync(mainProcess: MainProcessFixture): Promise<readonly string[]> {
  return await mainProcess.application.evaluate(async ({ webContents }) => {
    const [guest] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    const found = await guest?.debugger.sendCommand("Target.getTargets", { filter: [{ type: "worker" }] }) as { readonly targetInfos: readonly { readonly url: string; readonly parentFrameId?: string }[] };
    const frames = JSON.stringify(await guest?.debugger.sendCommand("Page.getFrameTree"));
    return found.targetInfos.filter(t => t.url !== "" || frames.includes(t.parentFrameId ?? "")).map(t => t.url);
  });
}

async function readWorkerTracesAsync(mainProcess: MainProcessFixture, server: MarkedServerFixture, name: string): Promise<readonly string[]> {
  const addresses = await readWorkerAddressesAsync(mainProcess);
  const isKnown = addresses.includes(server.workerAddressOf(name)) || addresses.includes(String.empty);
  const failure = server.places.get(`${name}Failed`);
  return [...Object.isUndefined(failure) ? [] : [failure], ...isKnown ? ["target"] : []];
}

async function startWorkerAsync(mainProcess: MainProcessFixture, server: MarkedServerFixture, name: string): Promise<void> {
  await readLoadingViewAsync(mainProcess, `for (let index = 0; index < frames.length; index += 1) frames[index].postMessage(${JSON.stringify(server.workerAddressOf(name))}, "*"); null`);
}

async function startWorkerAgainAsync(mainProcess: MainProcessFixture, server: MarkedServerFixture, name: string): Promise<void> {
  expect(await readWorkerTracesAsync(mainProcess, server, name), `${name} didn't report, though it was refused or exists`).toEqual([]);
  console.log(`${name} never ran, and nothing refused or held it, so its frame starts it once more (desktop#1131).`);
  await startWorkerAsync(mainProcess, server, name);
}

function readLoadingViewAsync(mainProcess: MainProcessFixture, script: string): Promise<unknown> {
  return mainProcess.application.evaluate(({ webContents }, code) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    return first === undefined ? null : first.mainFrame.executeJavaScript(code);
  }, script);
}

function readFirstFrameAsync(mainProcess: MainProcessFixture, script: string): Promise<{ address: string; value: unknown } | null> {
  return mainProcess.application.evaluate(async ({ webContents }, code) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    const frame = first?.mainFrame.frames[0] ?? null;
    return frame === null ? null : { address: frame.url, value: await frame.executeJavaScript(code) };
  }, script);
}

function readFirstViewAddressAsync(mainProcess: MainProcessFixture): Promise<{ address: string; isLoading: boolean } | null> {
  return readViewAddressAsync(mainProcess, 0);
}

function readViewAddressAsync(mainProcess: MainProcessFixture, index: number): Promise<{ address: string; isLoading: boolean } | null> {
  return mainProcess.application.evaluate(({ webContents }, place) => {
    const view = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[place];
    return view === undefined ? null : { address: view.getURL(), isLoading: view.isLoading() };
  }, index);
}

function waitForNextPageAsync(mainProcess: MainProcessFixture, index: number): Promise<string | null> {
  return mainProcess.application.evaluate(({ webContents }, place) => {
    const view = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[place];
    return view === undefined ? null : new Promise<string>(resolve => view.once("did-navigate", () => view.once("did-stop-loading", () => resolve(view.getURL()))));
  }, index);
}

function clickInFirstViewAsync(mainProcess: MainProcessFixture, x: number, y: number, button: "left" | "middle" = "left"): Promise<boolean> {
  return new ViewPressFixture(mainProcess).pressAsync(null, x, y, button);
}

function clickInViewAtAsync(mainProcess: MainProcessFixture, url: string, x: number, y: number): Promise<boolean> {
  return new ViewPressFixture(mainProcess).pressAsync(url, x, y, "left");
}

function readCoveringViewAsync(window: Page): Promise<string | null> {
  return window.evaluate(() => {
    const corners = [document.elementFromPoint(2, 2), document.elementFromPoint(innerWidth - 2, innerHeight - 2)];
    const [first] = corners;
    return corners.every(t => t?.tagName === "WEBVIEW" && t === first) ? first?.getAttribute("webpreferences")?.replace("noldovaView=view:", "") ?? null : null;
  });
}

function readFillingViewsAsync(window: Page): Promise<readonly (string | null)[]> {
  return window.evaluate(() => [...document.querySelectorAll("webview")].filter(t => {
    const box = t.getBoundingClientRect();
    return t.closest(":popover-open") !== null && t.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && box.x === 0 && box.y === 0 && box.width === innerWidth && box.height === innerHeight;
  }).map(t => t.getAttribute("webpreferences")?.replace("noldovaView=view:", "") ?? null));
}

function commandClickInFirstViewAsync(mainProcess: MainProcessFixture, x: number, y: number): Promise<boolean> {
  return new ViewPressFixture(mainProcess).pressAsync(null, x, y, "left", true);
}

function isFirstDebuggerAttachedAsync(mainProcess: MainProcessFixture): Promise<boolean> {
  return mainProcess.application.evaluate(({ webContents }) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    return first !== undefined && first.debugger.isAttached();
  });
}

function countWindowsAsync(mainProcess: MainProcessFixture): Promise<number> {
  return mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
}

function countPopUpsAsync(mainProcess: MainProcessFixture): Promise<number> {
  return mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter(t => t.getParentWindow() !== null).length);
}

function closePopUpsAsync(mainProcess: MainProcessFixture): Promise<void> {
  return mainProcess.application.evaluate(({ BrowserWindow }) => {
    for (const popUp of BrowserWindow.getAllWindows().filter(t => t.getParentWindow() !== null))
      popUp.close();
  });
}

async function pressInHoldingPopUpAsync(mainProcess: MainProcessFixture): Promise<void> {
  await expect.poll(() => mainProcess.application.evaluate(async ({ BrowserWindow }) => {
    const found = BrowserWindow.getAllWindows().find(t => t.webContents.getURL().endsWith("/holding"));
    for (const type of ["mouseDown", "mouseUp"] as const)
      found?.webContents.sendInputEvent({ type, x: 50, y: 50, button: "left", clickCount: 1 });
    return found?.webContents.executeJavaScript("globalThis.isPressed === true && navigator.userActivation.hasBeenActive");
  })).toBe(true);
}

function readWindowFillAsync(mainProcess: MainProcessFixture): Promise<IWindowFill | null> {
  return mainProcess.application.evaluate(({ BrowserWindow, screen }) => {
    const [first] = BrowserWindow.getAllWindows();
    if (first === undefined)
      return null;
    const bounds = first.getBounds();
    return { isFull: first.isFullScreen(), isMaximized: first.isMaximized(), bounds, display: screen.getDisplayMatching(bounds).bounds };
  });
}

function withoutMacPlace(fill: IWindowFill | null): unknown {
  return process.platform === "darwin" && !Object.isNull(fill) ? { ...fill, bounds: [fill.bounds.width, fill.bounds.height] } : fill;
}

async function fillFromFirstViewAsync(mainProcess: MainProcessFixture): Promise<void> {
  const before = await readWindowFillAsync(mainProcess);
  expect(before?.isFull).toBe(false);
  expect(await clickInFirstViewAsync(mainProcess, 50, 50)).toBe(true);
  await expect.poll(async () => {
    const filled = await readWindowFillAsync(mainProcess);
    return filled === null ? null : [filled.isFull, filled.bounds];
  }, { timeout: 10_000 }).toEqual([true, process.platform === "linux" ? before?.bounds : before?.display]);
  await expect.poll(() => readFirstViewAsync(mainProcess, "document.fullscreenElement?.id ?? null")).toBe("v");
  await expect.poll(() => mainProcess.window.evaluate(() => document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.tagName)).toBe("WEBVIEW");
}

async function openFullScreenPageAsync(window: Page, origin: string): Promise<void> {
  await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
  await CommandSearchFixture.searchAsync(window, "Open the page");
  await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
  await window.keyboard.press("Enter");
  await expect(view(window, 1)).toHaveAttribute("data-view", /./);
  await requestAsync(window, "pages.allow", [origin]);
  expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/full` })).toEqual({ kind: "Started", origin: null });
  await expect(view(window, 0)).toHaveText("Windowed 0");
}

async function hangFirstViewAsync(mainProcess: MainProcessFixture): Promise<() => boolean> {
  await readFirstViewAsync(mainProcess, "void setTimeout(() => { document.title = \"Hanging\"; const end = Date.now() + 8000; while (Date.now() < end); }, 0)");
  await expect.poll(() => mainProcess.application.evaluate(({ webContents }) => webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[0]?.getTitle())).toBe("Hanging");
  let hasAnswered = false;
  void readFirstViewAsync(mainProcess, "1").then(() => {
    hasAnswered = true;
  }, () => undefined);
  return () => hasAnswered;
}

function holdFullScreenDeadlineAsync(mainProcess: MainProcessFixture, isHeld: boolean): Promise<void> {
  return mainProcess.application.evaluate(({ webContents }, held) => {
    const timers = process.getBuiltinModule("node:timers/promises");
    const wait = globalThis.nativeWait ?? timers.setTimeout;
    globalThis.nativeWait = wait;
    timers.setTimeout = held
      ? (milliseconds, value, options) => wait(milliseconds === 1000 ? 600_000 : milliseconds, value, options)
      : wait;
    process.getBuiltinModule("node:module").syncBuiltinESMExports();
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    if (first === undefined)
      return;
    Reflect.deleteProperty(first, "sendInputEvent");
    if (!held)
      return;
    const notes: string[] = [];
    globalThis.entryNotes = notes;
    const send = first.sendInputEvent.bind(first);
    first.sendInputEvent = input => {
      if (input.type === "keyDown" && "keyCode" in input)
        notes.push(input.keyCode);
      send(input);
    };
    first.once("enter-html-full-screen", () => notes.push("entered"));
  }, isHeld);
}

async function resizeWhileItEntersBusyAsync(mainProcess: MainProcessFixture, isFrame: boolean): Promise<void> {
  const window = mainProcess.window;
  heldResponses.length = 0;
  await holdFullScreenDeadlineAsync(mainProcess, true);
  await mainProcess.application.evaluate(({ webContents }, inFrame) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    const script = "void document.getElementById('v').requestFullscreen(); const held = new XMLHttpRequest(); held.open('GET', '/held', false); held.send();";
    void (inFrame ? first?.mainFrame.frames[0] : first?.mainFrame)?.executeJavaScript(`(() => { ${script} })()`, true);
  }, isFrame);
  await expect.poll(() => heldResponses.length).toBe(1);
  const notesAsync = (): Promise<string | undefined> => mainProcess.application.evaluate(() => globalThis.entryNotes?.join(","));
  await expect.poll(notesAsync).toBe("entered");
  if (isFrame) {
    await expect.poll(() => readFirstViewAsync(mainProcess, "document.fullscreenElement !== null")).toBe(true);
    await readFirstViewAsync(mainProcess, "new Promise(resolve => requestAnimationFrame(() => resolve(true)))");
  }
  const height = await window.locator("webview").first().evaluate(async (webview: HTMLElement) => {
    webview.style.setProperty("height", "200px");
    for (let frame = 0; frame < 2; frame += 1)
      await new Promise(resolve => requestAnimationFrame(resolve));
    return webview.getBoundingClientRect().height;
  });
  expect([height, heldResponses[0]?.writableEnded, await notesAsync()], "the view resized while its page was busy, with no Escape from the host").toEqual([200, false, "entered"]);
  heldResponses[0]?.writeHead(200, { "Cache-Control": "no-store" }).end();
  await expect.poll(notesAsync).toBe("entered,Escape");
}

function pressInHungViewAsync(mainProcess: MainProcessFixture, keyCode: string,
  modifiers: readonly ("control" | "meta" | "shift" | "alt")[] = [process.platform === "darwin" ? "meta" : "control"]): Promise<void> {
  return mainProcess.application.evaluate(({ webContents }, [key, held]) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    first?.sendInputEvent({ type: "keyDown", keyCode: key, modifiers: [...held] });
  }, [keyCode, modifiers] as const);
}

function markCoveredFramesAsync(window: Page): Promise<void> {
  return window.evaluate(() => {
    function look(): void {
      if (document.elementFromPoint(2, 2)?.tagName === "WEBVIEW")
        document.documentElement.setAttribute("data-was-covered", "yes");
      requestAnimationFrame(look);
    }
    look();
  });
}

function noteWindowEventsAsync(mainProcess: MainProcessFixture): Promise<void> {
  return mainProcess.application.evaluate(({ BrowserWindow }) => {
    const first = BrowserWindow.getAllWindows()[0];
    const notes: string[] = [];
    Reflect.set(globalThis, "windowNotes", notes);
    first?.on("enter-full-screen", () => notes.push("entered"));
    first?.on("leave-full-screen", () => notes.push("left"));
  });
}

function leaveAsItEntersAsync(mainProcess: MainProcessFixture): Promise<void> {
  return mainProcess.application.evaluate(({ BrowserWindow, webContents }) => {
    const [guest] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    const window = BrowserWindow.getAllWindows()[0];
    if (guest === undefined || window === undefined)
      return;
    const fill = window.setFullScreen.bind(window);
    window.setFullScreen = isFull => {
      window.setFullScreen = fill;
      fill(isFull);
      setImmediate(() => {
        guest.emit("leave-html-full-screen");
        guest.sendInputEvent({ type: "keyDown", keyCode: "Escape" });
      });
    };
  });
}

function endAsItMovesAsync(mainProcess: MainProcessFixture, way: "close" | "quit", move: "enters" | "leaves", moment: "asks" | "moves"): Promise<void> {
  return mainProcess.application.evaluate(({ app, BrowserWindow, webContents }, [end, when, at]) => {
    const [guest] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    const host = guest?.hostWebContents ?? null;
    const window = host === null ? null : BrowserWindow.fromWebContents(host);
    if (guest === undefined || window === null)
      return;
    const endLater = (): void => void setImmediate(() => end === "quit" ? app.quit() : window.close());
    if (at === "asks") {
      if (when === "enters")
        guest.once("enter-html-full-screen", endLater);
      else
        guest.once("leave-html-full-screen", endLater);
      return;
    }
    const fill = window.setFullScreen.bind(window);
    window.setFullScreen = isFull => {
      fill(isFull);
      if (isFull !== (when === "enters"))
        return;
      window.setFullScreen = fill;
      endLater();
    };
  }, [way, move, moment] as const);
}

function isFirstViewsWindowFullAsync(mainProcess: MainProcessFixture): Promise<boolean> {
  return mainProcess.application.evaluate(({ BrowserWindow, webContents }) => {
    const [guest] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    const host = guest?.hostWebContents ?? null;
    return host !== null && BrowserWindow.fromWebContents(host)?.isFullScreen() === true;
  });
}

function noteCoverAsync(mainProcess: MainProcessFixture): Promise<void> {
  return mainProcess.application.evaluate(({ BrowserWindow, screen }) => {
    const [window] = BrowserWindow.getAllWindows();
    if (window === undefined)
      return;
    screen.getDisplayMatching = () => ({ ...screen.getPrimaryDisplay(), bounds: { x: 0, y: 0, width: 1, height: 1 } });
    const readNow = (): string => {
      const { width, height } = window.getBounds();
      const shown = window.contentView.children.filter(t => t.getVisible()).map(t => t.getBounds());
      return shown.length === 0 ? "hidden" : shown.some(t => t.x === 0 && t.y === 0 && t.width >= width && t.height >= height) ? "covers" : "short";
    };
    const first = window.getBounds().width;
    const atChange: string[] = [];
    const notes = { atChange, hasGrown: false, whileShown: "covers", readNow };
    Reflect.set(globalThis, "coverNotes", notes);
    const fill = window.setFullScreen.bind(window);
    window.setFullScreen = isFull => {
      atChange.push(readNow());
      fill(isFull);
    };
    window.on("resize", () => {
      notes.hasGrown ||= window.getBounds().width > first;
      if (readNow() === "short")
        notes.whileShown = "short";
    });
  });
}

function holdCoverAsync(mainProcess: MainProcessFixture): Promise<void> {
  return mainProcess.application.evaluate(({ BrowserWindow, webContents }) => {
    const [window] = BrowserWindow.getAllWindows();
    if (window === undefined)
      return;
    const kind = Object.getPrototypeOf(window.webContents) as typeof window.webContents;
    const load = kind.loadURL;
    const held = Promise.withResolvers<void>();
    kind.loadURL = async function (this: typeof kind, ...values: Parameters<typeof load>) {
      if (values[0].startsWith("data:"))
        await held.promise;
      return load.apply(this, values);
    };
    const notes = { hasShown: false };
    Reflect.set(globalThis, "heldCover", notes);
    const watch = setInterval(() => notes.hasShown ||= window.contentView.children.some(t => t.getVisible()), 10);
    const fill = window.setFullScreen.bind(window);
    let isTurned = false;
    window.setFullScreen = isFull => {
      fill(isFull);
      if (isTurned)
        return;
      if (!isFull) {
        isTurned = true;
        held.resolve();
        window.once("leave-full-screen", () => clearInterval(watch));
        return;
      }
      setImmediate(() => {
        const guest = webContents.getAllWebContents().find(t => t.getType() === "webview");
        guest?.emit("leave-html-full-screen");
        guest?.sendInputEvent({ type: "keyDown", keyCode: "Escape" });
      });
    };
  });
}

function isCoverLoadedAsync(mainProcess: MainProcessFixture): Promise<boolean> {
  return mainProcess.application.evaluate(({ BrowserWindow, WebContentsView }) => {
    const views = BrowserWindow.getAllWindows()[0]?.contentView.children ?? [];
    return views.some(t => t instanceof WebContentsView && t.webContents.getURL().startsWith("data:") && !t.webContents.isLoading());
  });
}

function failCoverLoadsAsync(mainProcess: MainProcessFixture): Promise<void> {
  return mainProcess.application.evaluate(({ BrowserWindow }) => {
    const [window] = BrowserWindow.getAllWindows();
    if (window === undefined)
      return;
    const kind = Object.getPrototypeOf(window.webContents) as typeof window.webContents;
    const load = kind.loadURL;
    const notes = { loads: 0 };
    Reflect.set(globalThis, "failedCovers", notes);
    kind.loadURL = function (this: typeof kind, ...values: Parameters<typeof load>) {
      if (!values[0].startsWith("data:"))
        return load.apply(this, values);
      notes.loads += 1;
      return Promise.reject(new Error("The cover can't load."));
    };
  });
}

function readFailedCoversAsync(mainProcess: MainProcessFixture): Promise<unknown> {
  return mainProcess.application.evaluate(({ BrowserWindow }) => {
    const [window] = BrowserWindow.getAllWindows();
    const { loads } = Reflect.get(globalThis, "failedCovers") as { readonly loads: number };
    return { loads, closed: window?.listenerCount("closed"), resize: window?.listenerCount("resize"), views: window?.contentView.children.length };
  });
}

function readCoverNotesAsync(mainProcess: MainProcessFixture): Promise<{ readonly atChange: readonly string[]; readonly hasGrown: boolean; readonly whileShown: string; readonly now: string }> {
  return mainProcess.application.evaluate(() => {
    const { readNow, ...notes } = Reflect.get(globalThis, "coverNotes") as { readonly atChange: readonly string[]; readonly hasGrown: boolean; readonly whileShown: string; readonly readNow: () => string };
    return { ...notes, now: readNow() };
  });
}

function readWindowEventsAsync(mainProcess: MainProcessFixture): Promise<string> {
  return mainProcess.application.evaluate(() => {
    const notes: unknown = Reflect.get(globalThis, "windowNotes");
    return Array.isArray(notes) ? notes.join(",") : "";
  });
}

function readFullScreenViewAsync(window: Page): Promise<string> {
  return window.evaluate(() => {
    const guest = document.querySelector("webview");
    return [document.fullscreenElement === null ? "in place" : "full screen", guest === null ? "gone" : getComputedStyle(guest).visibility,
      document.elementFromPoint(2, 2)?.tagName === "WEBVIEW" ? "covers" : "covers nothing"].join(", ");
  });
}

function changeFramesAsync(mainProcess: MainProcessFixture, code: string): Promise<unknown> {
  return mainProcess.application.evaluate(({ webContents }, script) => {
    const page = webContents.getAllWebContents().find(t => t.getURL().includes("/framed?"));
    return page === undefined ? Promise.reject(new Error("No page with a frame is open.")) : page.mainFrame.executeJavaScript(script);
  }, code);
}

function pressEscapeInWindowAsync(mainProcess: MainProcessFixture): Promise<void> {
  return mainProcess.application.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0]?.webContents.sendInputEvent({ type: "keyDown", keyCode: "Escape" });
  });
}

function portOf(server: Server): number {
  const address = server.address();
  if (Object.isNull(address) || Object.isString(address))
    throw new Error("The test server is not listening on a port.");
  return address.port;
}

async function startServerAsync(hasDefaultIcon: boolean = false): Promise<Server> {
  const server = createServer((request, response) => {
    if (hasDefaultIcon && request.url === "/favicon.ico") {
      response.writeHead(200, { "Content-Type": "image/x-icon" }).end(ico());
      return;
    }
    if (request.url?.startsWith(`http://${reboundName}:`) === true) {
      proxiedRequests.push(`${request.method ?? String.empty} ${request.url}`);
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end("<!doctype html><title>Rebound page</title><p>Rebound page</p>");
      return;
    }
    if (request.url === "/partitioned") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Set-Cookie": "p=1; Path=/; Max-Age=9999; Secure; SameSite=None; Partitioned" }).end("<!doctype html><title>Framed</title>");
      return;
    }
    if (request.url === "/forward") {
      response.writeHead(302, { Location: `http://localhost:${request.socket.localPort}/second` }).end();
      return;
    }
    if (request.url?.startsWith("/frames") === true) {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(framesPage);
      return;
    }
    if (request.url === "/access") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(accessPage);
      return;
    }
    if (request.url === "/full" || request.url === "/full?side") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(fullScreenPage);
      return;
    }
    if (request.url === "/plain" || request.url === "/dark-scheme") {
      const style = request.url === "/plain" ? String.empty : "<style>:root { color-scheme: dark; }</style>";
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(`<!doctype html><title>${request.url.slice(1)}</title>${style}<p>Text</p>`);
      return;
    }
    if (request.url === "/dropped") {
      request.socket.destroy();
      return;
    }
    if (request.url === "/held") {
      heldResponses.push(response);
      return;
    }
    if (request.url === "/full-closed") {
      const script = `const root = document.getElementById("h").attachShadow({ mode: "closed" }); root.innerHTML = '<iframe allow="fullscreen" src="http://localhost:${request.socket.localPort}/full" style="display:block;border:0;width:400px;height:100vh"></iframe>';`;
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(`<!doctype html><title>Embedding</title><body style="margin:0"><div id="h"></div><script>${script}</script></body>`);
      return;
    }
    if (request.url === "/full-embedded") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(`<!doctype html><title>Embedding</title><body style="margin:0"><iframe allow="fullscreen" src="http://localhost:${request.socket.localPort}/full" style="display:block;border:0;width:400px;height:100vh"></iframe></body>`);
      return;
    }
    if (request.url?.startsWith("/full-framed?") === true) {
      const frame = `<style>iframe{position:absolute;left:0;top:${Number(request.url.slice("/full-framed?".length))}px;width:600px;height:300px;border:0;visibility:hidden}#v:fullscreen iframe{visibility:visible}</style><iframe src="http://localhost:${request.socket.localPort}/first"></iframe>`;
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(fullScreenPage.replace("Play</div>", `Play${frame}</div>`));
      return;
    }
    if (request.url === "/keys") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(keysPage);
      return;
    }
    if (request.url === "/slow-keys") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(slowKeyPage);
      return;
    }
    if (request.url === "/type") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(typePage);
      return;
    }
    if ((request.url ?? String.empty).startsWith("/form?")) {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(request.url?.endsWith("&manual") === true ? manualFormPage : formPage);
      return;
    }
    if (request.url === "/focus" || (request.url ?? String.empty).startsWith("/focus?")) {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(focusPage);
      return;
    }
    if (request.url === "/loading") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).write("<!doctype html><title>Loading page</title><p>Loading page</p>");
      return;
    }
    if (request.url === "/pressed") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(pressedPage);
      return;
    }
    if (request.url === "/clicks") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(clicksPage);
      return;
    }
    if ((request.url ?? String.empty).startsWith("/field?")) {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(fieldPage);
      return;
    }
    if (request.url === "/links") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(linksPage);
      return;
    }
    if (request.url === "/links-loading") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).write(linksPage);
      return;
    }
    if (request.url === "/presses") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(pressPage);
      return;
    }
    if (request.url === "/frame") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(framePage);
      return;
    }
    if (request.url === "/link-frame") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(linkFramePage);
      return;
    }
    if (request.url === "/key-frame") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(keyFramePage);
      return;
    }
    if (request.url === "/press-frame") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(pressFramePage);
      return;
    }
    if (request.url?.startsWith("/framed?") === true) {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(FramedPage.html(decodeURIComponent(request.url.slice("/framed?".length))));
      return;
    }
    if (request.url?.startsWith("/pop-up-opener?") === true) {
      const asked = JSON.parse(decodeURIComponent(request.url.slice("/pop-up-opener?".length))) as IPopUpRequest;
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(popUpOpenerPage(asked, Number(request.socket.localPort)));
      return;
    }
    if (request.url === "/moves-on/redirect") {
      response.writeHead(302, { Location: `http://localhost:${request.socket.localPort}/sign-in?code=secret` }).end();
      return;
    }
    if (request.url === "/moves-on/link" || request.url === "/moves-on/script") {
      const move = request.url.endsWith("link") ? "document.querySelector(\"a\").click()" : "location.href = document.querySelector(\"a\").href";
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(`<!doctype html><title>Moves on</title><a href="http://localhost:${request.socket.localPort}/sign-in?code=secret">On</a><script>addEventListener("load", () => setTimeout(() => ${move}));</script>`);
      return;
    }
    if (request.url === "/away-and-back") {
      response.writeHead(302, { Location: `http://localhost:${request.socket.localPort}/back` }).end();
      return;
    }
    if (request.url === "/back") {
      response.writeHead(302, { Location: `http://${host}:${request.socket.localPort}/filtered-sign-in?id=1` }).end();
      return;
    }
    if (request.url === "/leaking?code=secret" || request.url === "/holding") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(request.url === "/holding" ? holdingPage : leakingPage);
      return;
    }
    if (request.url === "/sign-in-opener") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(signInOpenerPage);
      return;
    }
    if (request.url === "/filtered-sign-in-opener") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(filteredSignInOpenerPage);
      return;
    }
    if (request.url === "/filtered-sign-in?id=1") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(filteredSignInPage);
      return;
    }
    if (request.url === "/sign-in") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(signInPage);
      return;
    }
    if (request.url === "/opener") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(openerPage);
      return;
    }
    if (request.url === "/large.png" || request.url === "/small.png") {
      iconRequests.push(`${request.headers.host ?? String.empty}${request.url}`);
      response.writeHead(200, { "Content-Type": "image/png" }).end(png(request.url === "/large.png" ? 128 : 16));
      return;
    }
    if (request.url === "/vector-page") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Set-Cookie": "fixture=present; Path=/" }).end(iconPage("Vector", "/vector.svg"));
      return;
    }
    if (request.url === "/vector.svg") {
      iconRequests.push(request.headers.cookie === undefined && request.headers.authorization === undefined ? "anonymous" : "credentials");
      response.writeHead(200, { "Content-Type": "image/svg+xml" }).end(
        '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="64" viewBox="0 0 32 16"><circle cx="8" cy="8" r="7" fill="blue"/></svg>');
      return;
    }
    if (request.url === "/icon.ico") {
      iconRequests.push(request.url);
      response.writeHead(200, { "Content-Type": "image/x-icon" }).end(ico());
      return;
    }
    if (request.url === "/huge.png") {
      iconRequests.push(request.url);
      const icon = png(16);
      response.writeHead(200, { "Content-Type": "image/png" }).end(Buffer.concat([icon, Buffer.alloc(1_048_577 - icon.length)]));
      return;
    }
    if (request.url === "/moved.png") {
      iconRequests.push(request.url);
      response.writeHead(302, { Location: "/small.png" }).end();
      return;
    }
    if (request.url === "/missing.png") {
      iconRequests.push(request.url);
      response.writeHead(404, { "Content-Type": "image/png" }).end(png(16));
      return;
    }
    if (request.url?.startsWith("/icon-of?") === true) {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(iconPage("Icon page", request.url.slice("/icon-of?".length)));
      return;
    }
    if (request.url === "/icon") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(iconPage("Icon page", "/large.png"));
      return;
    }
    if (request.url?.startsWith("/foreign-icon?") === true) {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(iconPage("Foreign icon page", `${decodeURIComponent(request.url.slice("/foreign-icon?".length))}/small.png`, "/small.png"));
      return;
    }
    if (request.url?.startsWith("/privacy") === true) {
      servePrivacy(request, response);
      return;
    }
    if (request.url?.startsWith("/filtered?") === true) {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "max-age=600", "Content-Security-Policy": "script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'" }).end(request.url === "/filtered?loading" ? `${filteredPage}<img src="/unanswered">` : filteredPage);
      return;
    }
    if (request.url === "/unanswered")
      return;
    if (request.url === "/moved-filtered") {
      response.writeHead(302, { Location: "/filtered?moved" }).end();
      return;
    }
    if (request.url?.startsWith("/moving-frame?") === true) {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(`<!doctype html><script src="/frame.js${request.url.slice("/moving-frame".length)}"></script>`);
      return;
    }
    if (request.url?.startsWith("/sent-file?") === true) {
      filterRequests.push(request.url);
      response.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Disposition": "attachment; filename=\"sent.bin\"" }).end("sent");
      return;
    }
    if (request.url === "/film.mp4") {
      response.writeHead(200, { "Content-Type": "video/mp4", "Cache-Control": "no-store" }).end(Buffer.alloc(1_048_576));
      return;
    }
    if (request.url?.startsWith("/no-content?") === true) {
      filterRequests.push(request.url);
      response.writeHead(204).end();
      return;
    }
    if (request.url === "/filtered-frame") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end("<!doctype html><script>globalThis.seen = String(globalThis.fixed);</script>");
      return;
    }
    if (request.url === "/wanted.js" || request.url === "/ads/unwanted.js") {
      filterRequests.push(request.url);
      response.writeHead(200, { "Content-Type": "text/javascript" }).end(`globalThis.loaded = [...globalThis.loaded ?? [], ${JSON.stringify(request.url)}];`);
      return;
    }
    const title = titles.get(request.url ?? String.empty);
    if (Object.isUndefined(title)) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(`<!doctype html><title>${title}</title><p>${title}</p>`);
  });
  server.on("upgrade", (request: IncomingMessage, socket: Socket) => {
    notePrivacy("socket", request);
    socket.destroy();
  });
  server.listen(0, host);
  await once(server, "listening");
  return server;
}

function notePrivacy(kind: string, request: IncomingMessage): void {
  const headers = request.headers;
  privacyRequests.push([kind, headers.cookie ?? "-", headers.referer ?? "-", String(headers["sec-gpc"] ?? "-")].join(" "));
}

function servePrivacy(request: IncomingMessage, response: ServerResponse): void {
  const kind = (request.url ?? String.empty).slice("/privacy-".length).replace(/\?.*$/, String.empty);
  const other = `b.localhost:${String(request.socket.localPort)}`;
  notePrivacy(kind, request);
  if (kind === "image")
    privacySockets.set(request.socket, (privacySockets.get(request.socket) ?? new Set()).add(new URL(request.headers.referer ?? "http://none/").host));
  if (kind === "page") {
    const script = `const told = new Promise(resolve => addEventListener("message", t => resolve(t.data))); const closed = new Promise(resolve => { new WebSocket("ws://${other}/privacy-socket").onerror = resolve; }); addEventListener("load", async () => { const frame = await told; await closed; document.getElementById("link").click(); globalThis.shown = [frame, String(navigator.globalPrivacyControl)]; });`;
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Set-Cookie": "own=a; SameSite=None; Secure", "Referrer-Policy": "unsafe-url" })
      .end(`<!doctype html><title>Privacy</title><a id="link" href="#clicked" ping="http://${other}/privacy-ping">Link</a><script>${script}</script><img src="http://${other}/privacy-image?${String(privacyRequests.length)}${Date.now()}"><iframe src="http://${other}/privacy-frame"></iframe>`);
    return;
  }
  if (kind === "frame") {
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Set-Cookie": "kept=b; SameSite=None; Secure" })
      .end("<!doctype html><script>parent.postMessage([document.cookie, String(navigator.globalPrivacyControl)], \"*\");</script>");
    return;
  }
  if (kind === "image") {
    response.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "max-age=600" }).end(png(16));
    return;
  }
  response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Set-Cookie": "own=b; SameSite=None; Secure" }).end("<!doctype html><title>Own</title>");
}

async function stopServerAsync(server: Server): Promise<void> {
  server.closeAllConnections();
  server.close();
  await once(server, "close");
}

test.describe("web views", () => {
  test("a view of a profile opens and shows its page while the window still expects another view of that profile it kept, since only the kept view's own webview is claimed for it", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/form?page` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Form");
      const kept = await view(window, 0).getAttribute("data-view") ?? String.empty;
      const left = await PageBridgeFixture.evaluateAsync(window, (bridge, id) => [bridge.keepWebViews([["pages", id]]), bridge.expectWebView("pages", id)], kept);

      await CommandSearchFixture.searchAsync(window, "Open the side page");
      await window.keyboard.press("Enter");
      const side = window.locator("[data-tab-content=\"view/pages.side/1\"] [data-fixture-content=pages-view-0]");
      await expect(side).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);

      expect(left).toEqual([[true], true]);
      expect(await requestAsync(window, "pages.navigate", { view: 2, url: `${origin}/form?side` })).toEqual({ kind: "Started", origin: null });
      await expect(side).toHaveText("Form");
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a module's document opens two web views over its content and shows the first, its runtime part loads each from the one loopback origin it allows, is refused another, captures the shown one through the relay, attaches to it again once its debugger detaches, and both close with the document", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const tab = window.locator("nol-tab[data-tab-key=\"document/pages.page/1\"]");
    const server = await startServerAsync();
    try {
      const port = portOf(server);
      const origin = `http://${host}:${port}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();

      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");

      await expect(tab).toHaveAttribute("aria-selected", "true");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await expect(window.locator("[data-fixture-content=pages-failure]")).toHaveText(String.empty);
      const ids = [await view(window, 0).getAttribute("data-view"), await view(window, 1).getAttribute("data-view")];
      const content = await window.locator("[data-fixture-content=pages-content]").evaluate(t => {
        const rect = t.getBoundingClientRect();
        return { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) };
      });
      expect(content.width * content.height).toBeGreaterThan(0);
      await expect.poll(() => readPlacesAsync(window), { message: "no view shows before its first page" }).toEqual([[false, content], [false, expect.anything()]]);
      await expect.poll(() => requestAsync(window, "pages.list", null)).toEqual(ids.map(id => ({ id, pane: "pages.page", instance: "1", profileKey: "main" })));

      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/first` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("First page");
      await expect.poll(() => readPlacesAsync(window)).toEqual([[true, content], [false, expect.anything()]]);
      expect(await requestAsync(window, "pages.navigate", { view: 1, url: `${origin}/second` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 1)).toHaveText("Second page");
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `http://localhost:${port}/first` })).toEqual({ kind: "Refused", origin: `http://localhost:${port}` });
      expect(await requestAsync(window, "pages.capture", 0)).toBeGreaterThan(0);
      await expect(view(window, 0)).toHaveText("First page");
      await mainProcess.checkpointAsync("web-views-first-of-two");
      expect(await requestAsync(window, "pages.events", null)).toEqual(expect.arrayContaining(ids.flatMap(id => [`${id} Opened`, `${id} State`])));

      expect(await detachFirstDebuggerAsync(mainProcess)).toBe(true);
      await expect.poll(() => isFirstDebuggerAttachedAsync(mainProcess)).toBe(true);
      await expect.poll(() => requestAsync(window, "pages.capture", 0)).toBeGreaterThan(0);
      expect(await requestAsync(window, "pages.list", null)).toEqual(ids.map(id => ({ id, pane: "pages.page", instance: "1", profileKey: "main" })));
      expect(await requestAsync(window, "pages.events", null)).not.toEqual(expect.arrayContaining([`${ids[0]} Closed`]));

      await tab.focus();
      await window.keyboard.press("ControlOrMeta+KeyW");

      await expect(tab).toHaveCount(0);
      await expect.poll(() => requestAsync(window, "pages.list", null)).toEqual([]);
      await expect.poll(() => requestAsync(window, "pages.events", null)).toEqual(expect.arrayContaining(ids.map(id => `${id} Closed`)));
      await expect.poll(() => readPlacesAsync(window)).toEqual([]);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a shortcut pressed in a module's web view while its command is disabled reaches the page before the keys after it, and once enabled runs the command without the page seeing it", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const mod = process.platform === "darwin" ? "meta" : "control";
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/keys` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Keys");
      const order = await KeyOrderFixture.startAsync(mainProcess);

      await pressInFirstViewAsync(mainProcess, "L", [mod, "shift"]);
      await pressInFirstViewAsync(mainProcess, "5");
      await expect(view(window, 0)).toHaveText(/^Keys \S+ \S+$/);
      expect(await view(window, 0).textContent(), await order.readAsync()).toMatch(/^Keys [Ll] 5$/);
      await expect(window.getByRole("tab", { name: /Marked page/ })).toHaveCount(0);

      await CommandSearchFixture.searchAsync(window, "Allow the mark");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.allowMark");
      await window.keyboard.press("Enter");
      await expect(window.getByRole("tab", { name: /Mark allowed/ })).toHaveCount(1);
      await pressInFirstViewAsync(mainProcess, "L", [mod, "shift"]);
      await expect(window.getByRole("tab", { name: /Marked page/ })).toHaveCount(1);
      await pressInFirstViewAsync(mainProcess, "6");
      await expect(view(window, 0)).toHaveText(/^Keys [Ll] 5 6$/);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a key that comes while the engine still tells the host of a declined shortcut reaches the page after it", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const mod = process.platform === "darwin" ? "meta" : "control";
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/keys` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Keys");
      const order = await KeyOrderFixture.startAsync(mainProcess);
      await order.sendDuringCopyAsync("L", "5");
      await pressInFirstViewAsync(mainProcess, "L", [mod, "shift"]);
      await expect(view(window, 0)).toHaveText(/^Keys \S+ \S+$/);
      expect(await view(window, 0).textContent(), await order.readAsync()).toMatch(/^Keys [Ll] 5$/);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a shortcut pressed while its command is disabled and the key after it reach the page in order though the person goes to another window at once, and the next key after they come back follows", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const mod = process.platform === "darwin" ? "meta" : "control";
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/keys` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Keys");
      const order = await KeyOrderFixture.startAsync(mainProcess);
      await expect.poll(() => focusFirstViewAsync(mainProcess)).toBe(true);

      const away = await mainProcess.application.evaluateHandle(async ({ BrowserWindow, ipcMain, webContents }, held) => {
        const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
        const [shell] = BrowserWindow.getAllWindows();
        const channel = "desktop:webViewShortcutAnswer";
        const listeners = ipcMain.listeners(channel);
        const answers: unknown[][] = [];
        const answered = Promise.withResolvers<boolean>();
        const blurred = Promise.withResolvers<boolean>();
        const limit = setTimeout(() => {
          answered.resolve(false);
          blurred.resolve(false);
        }, 10_000);
        ipcMain.removeAllListeners(channel);
        ipcMain.on(channel, (...values) => {
          answers.push(values);
          answered.resolve(true);
        });
        const other = new BrowserWindow({ width: 300, height: 200, show: false });
        for (const type of ["keyDown", "keyUp"] as const)
          first?.sendInputEvent({ type, keyCode: "L", modifiers: [...held] });
        for (const type of ["keyDown", "keyUp"] as const)
          first?.sendInputEvent({ type, keyCode: "5" });
        const isAnswered = await answered.promise;
        shell?.once("blur", () => blurred.resolve(true));
        other.show();
        other.focus();
        const isBlurred = await blurred.promise;
        clearTimeout(limit);
        return {
          isAnswered,
          isBlurred,
          answer: () => {
            ipcMain.removeAllListeners(channel);
            for (const listener of listeners)
              ipcMain.on(channel, (...values) => Reflect.apply(listener, ipcMain, values));
            for (const values of answers)
              for (const listener of listeners)
                Reflect.apply(listener, ipcMain, values);
          },
          isAway: () => shell?.isFocused() === false,
          close: () => {
            other.destroy();
            shell?.focus();
          }
        };
      }, [mod, "shift"] as const);
      try {
        expect(await away.evaluate(t => [t.isAnswered, t.isBlurred])).toEqual([true, true]);
        await expect(view(window, 0)).toHaveText("Keys");
        await away.evaluate(t => t.answer());
        await expect(view(window, 0), await order.readAsync()).toHaveText(/^Keys [Ll] 5$/);
        expect(await away.evaluate(t => t.isAway())).toBe(true);
      }
      finally {
        await away.evaluate(t => t.close());
      }
      await pressInFirstViewAsync(mainProcess, "7");
      await expect(view(window, 0)).toHaveText(/^Keys [Ll] 5 7$/);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a key pressed in a module's web view runs the window's shortcut, reaches the window part as a key the module declares, or else reaches the page, and a key the runtime part sends through the relay is passed on, never taken for the person's", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const mod = process.platform === "darwin" ? "meta" : "control";
    const nativeF7 = process.platform === "darwin" ? 98 : process.platform === "win32" ? 118 : 73;
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/keys` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Keys");
      const id = await view(window, 0).getAttribute("data-view");

      await pressInFirstViewAsync(mainProcess, "F7");
      await expect(view(window, 0)).toHaveAttribute("data-keys", "find ");
      await requestAsync(window, "pages.press", { view: 0, key: "F7", code: "F7", nativeKeyCode: nativeF7 });
      await pressInFirstViewAsync(mainProcess, "5");
      await expect(view(window, 0)).toHaveText("Keys F7 5");
      await expect(view(window, 0)).toHaveAttribute("data-keys", "find ");
      await pressInFirstViewAsync(mainProcess, "P", [mod, "shift"]);
      await expect(window.getByRole("combobox", { name: /^Search / })).toBeVisible();
      await pressInFirstViewAsync(mainProcess, "6");
      await expect(view(window, 0)).toHaveText("Keys F7 5 6");

      await expect(view(window, 0)).toHaveAttribute("data-keys", "find ");
      expect(await requestAsync(window, "pages.events", null)).not.toEqual(expect.arrayContaining([`${id} Key`]));
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("Alt and a menu's letter pressed in a module's web view reaches its page first, and opens that menu with its first row focused only when the page left it unhandled", async ({ mainProcess }) => {
    test.skip(process.platform === "darwin", "macOS has no menu access letters.");
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      const menus = window.locator(".cdk-overlay-container nol-menu");
      const file = window.locator(".cdk-overlay-container nol-menu[data-place=\"desktop.file\"]");
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/access` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Access");
      await window.evaluate(() => {
        const opened: string[] = [];
        Reflect.set(globalThis, "openedMenus", opened);
        let shown: string | null = null;
        new MutationObserver(() => {
          const menu = document.querySelector(".cdk-overlay-container nol-menu");
          const place = menu === null ? null : String(menu.getAttribute("data-place"));
          if (place !== null && place !== shown)
            opened.push(place);
          shown = place;
        }).observe(document.body, { childList: true, subtree: true });
      });
      const opened = (): Promise<unknown> => window.evaluate(() => Reflect.get(globalThis, "openedMenus"));

      await pressInFirstViewAsync(mainProcess, "F", ["alt"]);
      await expect(file).toBeVisible();
      await expect(file.locator("button[nol-menu-item]").first()).toBeFocused();
      await expect(view(window, 0)).toHaveText("Access KeyF");
      await window.keyboard.press("Escape");
      await window.keyboard.press("Escape");
      await expect(menus).toHaveCount(0);

      await pressInFirstViewAsync(mainProcess, "E", ["alt"]);
      await pressInFirstViewAsync(mainProcess, "Q", ["alt"]);
      await expect(view(window, 0)).toHaveText("Access KeyF KeyE KeyQ");
      await pressInFirstViewAsync(mainProcess, "F", ["alt"]);
      await expect(file).toBeVisible();

      await expect.poll(opened).toEqual(["desktop.file", "desktop.file"]);
      await window.keyboard.press("Escape");
      await window.keyboard.press("Escape");
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("the host never turns a page's Runtime domain on, not for an access letter either, only the page's module does, and a frame in the page opens a menu by its access letter pressed right after Alt", async ({ mainProcess }) => {
    test.skip(process.platform === "darwin", "macOS has no menu access letters.");
    const window = mainProcess.window;
    const server = await startServerAsync();
    const takeSentAsync = (): Promise<string[]> => mainProcess.application.evaluate(() => {
      const sent: unknown = Reflect.get(globalThis, "sentCommands");
      return Array.isArray(sent) ? sent.splice(0).map(String) : [];
    });
    const frameTitleAsync = (): Promise<unknown> => mainProcess.application.evaluate(async ({ webContents }) => {
      const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      return first?.executeJavaScript("document.querySelector(\"iframe\")?.contentDocument.title");
    });
    try {
      const origin = `http://${host}:${portOf(server)}`;
      const file = window.locator(".cdk-overlay-container nol-menu[data-place=\"desktop.file\"]");
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/access` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Access");
      await mainProcess.application.evaluate(({ webContents }) => {
        const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
        if (first === undefined)
          return;
        const send = first.debugger.sendCommand.bind(first.debugger);
        const sent: string[] = [];
        Reflect.set(globalThis, "sentCommands", sent);
        first.debugger.sendCommand = (method, params, sessionId) => {
          sent.push(method === "Runtime.addBinding" ? `${method} ${JSON.stringify(params)}` : method);
          return send(method, params, sessionId);
        };
      });
      await mainProcess.application.evaluate(async ({ webContents }, page) => {
        const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
        await first?.executeJavaScript(`new Promise(resolve => { const frame = document.createElement("iframe"); frame.src = ${JSON.stringify(page)}; frame.onload = () => resolve(); document.body.append(frame); })`);
      }, `${origin}/access`);
      await expect.poll(frameTitleAsync).toBe("Access");

      await expect.poll(() => focusFirstViewAsync(mainProcess)).toBe(true);
      expect(await mainProcess.application.evaluate(async ({ webContents }) => {
        const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
        if (first === undefined)
          return "no view";
        const focused = String(await first.executeJavaScript("document.querySelector(\"iframe\").contentWindow.focus(); document.activeElement?.tagName"));
        first.sendInputEvent({ type: "keyDown", keyCode: "Alt", modifiers: ["alt"] });
        first.sendInputEvent({ type: "keyDown", keyCode: "F", modifiers: ["alt"] });
        first.sendInputEvent({ type: "keyUp", keyCode: "F", modifiers: ["alt"] });
        first.sendInputEvent({ type: "keyUp", keyCode: "Alt" });
        return focused;
      })).toBe("IFRAME");
      await expect(file).toBeVisible();
      await expect.poll(frameTitleAsync).toBe("Access KeyF");
      await window.keyboard.press("Escape");
      await expect(file).toHaveCount(0);
      await window.keyboard.press("Escape");
      const byTheHost = await takeSentAsync();

      await requestAsync(window, "pages.runtime", { view: 0, isEnabled: true });
      await expect.poll(() => requestAsync(window, "pages.protocol", null)).toContain("Runtime.executionContextCreated");
      await requestAsync(window, "pages.runtime", { view: 0, isEnabled: false });
      const byTheModule = await takeSentAsync();

      expect(["Page.getFrameTree", "Page.createIsolatedWorld", "Runtime.evaluate"].map(t => byTheHost.includes(t))).toEqual([true, true, true]);
      const hostsBindings = [["noldovaNoteLink", "noldova.linkRecord"], ["noldovaNoteFile", "noldova.files"], ["noldovaNoteHistory", "noldova.history"], ["noldovaNoteVideo", "noldova.prints"]].map(([name, executionContextName]) => `Runtime.addBinding ${JSON.stringify({ name, executionContextName })}`);
      expect(byTheHost.filter(t => t.startsWith("Runtime.") && t !== "Runtime.evaluate" && !hostsBindings.includes(t))).toEqual([]);
      expect(byTheModule.filter(t => t.startsWith("Runtime.") && !hostsBindings.includes(t))).toEqual(["Runtime.enable", "Runtime.disable"]);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("F6 pressed in a module's web view moves the window's focus out of the view to the next region, the status bar after the view's group, and Shift+F6 brings it back into the view", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/keys` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Keys");
      const focus = (): Promise<string> => window.evaluate(() => {
        const active = document.activeElement;
        if (active === null)
          return "none";
        if (active.classList.contains("nol-web-view-guest"))
          return "view";
        if (active.closest(".nol-web-view") !== null)
          return "inside";
        return active.closest("nol-status-bar") === null ? active.tagName : "status bar";
      });
      await window.evaluate(() => [...document.querySelectorAll<HTMLElement>(".nol-web-view-guest")].find(t => t.checkVisibility({ visibilityProperty: true }))?.focus());
      await expect.poll(focus).toBe("view");

      await pressInFirstViewAsync(mainProcess, "F6");
      await expect.poll(focus).toBe("status bar");
      await window.keyboard.press("Shift+F6");
      await expect.poll(focus).toBe("view");
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a key and text the runtime part sends through the relay reach the focused field of its web view's page, which keeps that field's focus, while the person's focus and keys stay in the window", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const tab = window.locator("nol-tab[data-tab-key=\"document/pages.page/1\"]");
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/type` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Type 0");
      await tab.focus();

      await requestAsync(window, "pages.type", { view: 0, text: "héllo" });
      await requestAsync(window, "pages.press", { view: 0, key: "q", code: "KeyQ", nativeKeyCode: 0 });
      await expect(view(window, 0)).toHaveText("Type héllo q 0");
      await window.keyboard.press("x");
      await requestAsync(window, "pages.press", { view: 0, key: "w", code: "KeyW", nativeKeyCode: 0 });

      await expect(view(window, 0)).toHaveText("Type héllo q w 0");
      await expect(tab).toBeFocused();
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a key the runtime part sends through the relay after a click is answered only once its page handled it, and the page hears that key alone", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/slow-keys` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Slow keys");
      expect(await requestAsync(window, "pages.click", { view: 0, x: 60, y: 25 })).toEqual(["Taken", "Taken"]);
      await readFirstViewAsync(mainProcess, "heard.splice(0)");

      expect(await requestAsync(window, "pages.press", { view: 0, key: "q", code: "KeyQ", nativeKeyCode: 0 })).toEqual(["Taken", "Taken"]);
      const answeredAt = Date.now();

      expect(await readFirstViewAsync(mainProcess, "heard")).toEqual(["keydown q", "keyup q"]);
      const handledAt = Number(await readFirstViewAsync(mainProcess, "handledAt"));
      expect(handledAt).toBeGreaterThan(0);
      expect(handledAt).toBeLessThanOrEqual(answeredAt);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a key and text the runtime part sends through the relay reach the focused field in a frame of another site, while the person's focus and keys stay in the window", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const tab = window.locator("nol-tab[data-tab-key=\"document/pages.page/1\"]");
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      const frameOrigin = `http://localhost:${portOf(server)}`;
      const page = `${origin}/framed?${encodeURIComponent(`${frameOrigin}/type`)}`;
      const readAsync = async (): Promise<unknown> => (await mainProcess.readFrameInViewAtAsync(page, "document.title"))?.value;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin, frameOrigin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: page })).toEqual({ kind: "Started", origin: null });
      await expect.poll(readAsync).toBe("Type 0");
      await expect(view(window, 0)).toHaveText("Framed");
      await tab.focus();

      await requestAsync(window, "pages.type", { view: 0, text: "héllo" });
      await requestAsync(window, "pages.press", { view: 0, key: "q", code: "KeyQ", nativeKeyCode: 0 });
      await expect.poll(readAsync).toBe("Type héllo q 0");
      await window.keyboard.press("x");
      await requestAsync(window, "pages.press", { view: 0, key: "w", code: "KeyW", nativeKeyCode: 0 });

      await expect.poll(readAsync).toBe("Type héllo q w 0");
      await expect(tab).toBeFocused();
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a relayed Enter that leaves a page with a frame of another site is answered whole, its key up by that page, before the next page comes", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await using server = await HeldLoadFixture.startAsync();
    const page = `${server.origin}/leaving`;
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
    await CommandSearchFixture.searchAsync(window, "Open the page");
    await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
    await window.keyboard.press("Enter");
    await expect(view(window, 1)).toHaveAttribute("data-view", /./);
    await requestAsync(window, "pages.allow", [server.origin, server.frameOrigin]);
    expect(await requestAsync(window, "pages.navigate", { view: 0, url: page })).toEqual({ kind: "Started", origin: null });
    await expect(view(window, 0)).toHaveText("Leaving");

    expect(await requestAsync(window, "pages.press", { view: 0, key: "Enter", code: "Enter", nativeKeyCode: 0 })).toEqual(["Taken", "Taken"]);
    await expect.poll(() => server.has("/up-in-field")).toBe(true);
    await expect.poll(() => server.has("/next")).toBe(true);
    server.release();

    await expect(view(window, 0)).toHaveText("Next");
    expect(server.has("/up-in-next-page")).toBe(false);
  });

  test("input an agent sends never pastes, copies or cuts, while the person's own does, also while an agent has the page", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    const readClipboardAsync = (): Promise<string> => mainProcess.application.evaluate(({ clipboard }) => clipboard.readText());
    try {
      const origin = `http://${host}:${portOf(server)}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/focus` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Focus - - - 0");
      await requestAsync(window, "pages.control", { view: 0, isControlled: true });
      await requestAsync(window, "pages.click", { view: 0, x: 60, y: 25 });
      await requestAsync(window, "pages.type", { view: 0, text: "typed" });
      await expect(view(window, 0)).toHaveText("Focus typed - first 0");
      expect(await runInFirstViewAsync(mainProcess, "first.select();")).toBe(true);
      await mainProcess.application.evaluate(({ clipboard }) => clipboard.writeText("kept"));

      for (const [key, code, modifiers] of clipboardKeys)
        expect([key, modifiers, await requestAsync(window, "pages.press", { view: 0, key, code, nativeKeyCode: 0, modifiers })]).toEqual([key, modifiers, ["ClipboardRefused", "ClipboardRefused"]]);
      if (process.platform === "linux")
        expect(await requestAsync(window, "pages.click", { view: 0, x: 250, y: 25, button: "middle" })).toEqual(["ClipboardRefused", "ClipboardRefused"]);
      expect(await requestAsync(window, "pages.press", { view: 0, key: "k", code: "KeyK", nativeKeyCode: 0 })).toEqual(["Taken", "Taken"]);

      await expect(view(window, 0)).toHaveText("Focus typed - first 0 k");
      expect(await readClipboardAsync()).toBe("kept");
      await pressInFirstViewAsync(mainProcess, "Insert", ["shift"]);
      await expect.poll(() => readFirstViewAsync(mainProcess, "first.value")).toBe("kept");
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("input an agent sends never pastes, copies or cuts in a frame of another site or a pop-up", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    const refuseAsync = async (): Promise<void> => {
      for (const [key, code, modifiers] of clipboardKeys)
        expect([key, modifiers, await requestAsync(window, "pages.press", { view: 0, key, code, nativeKeyCode: 0, modifiers })]).toEqual([key, modifiers, ["ClipboardRefused", "ClipboardRefused"]]);
      if (process.platform === "linux")
        expect(await requestAsync(window, "pages.click", { view: 0, x: 60, y: 25, button: "middle" })).toEqual(["ClipboardRefused", "ClipboardRefused"]);
    };
    try {
      const origin = `http://${host}:${portOf(server)}`;
      const frameOrigin = `http://localhost:${portOf(server)}`;
      const page = `${origin}/framed?${encodeURIComponent(`${frameOrigin}/focus`)}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin, frameOrigin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: page })).toEqual({ kind: "Started", origin: null });
      await expect.poll(async () => (await mainProcess.readFrameInViewAtAsync(page, "document.title"))?.value).toBe("Focus - - - 0");
      await mainProcess.readFrameInViewAtAsync(page, "void first.focus()");
      await expect.poll(async () => (await mainProcess.readFrameInViewAtAsync(page, "document.activeElement?.id"))?.value).toBe("first");
      const recorded = "globalThis.got = []; for (const kind of [\"keydown\", \"mousedown\", \"paste\", \"copy\", \"cut\"]) addEventListener(kind, () => globalThis.got.push(kind), true); true";
      await mainProcess.readFrameInViewAtAsync(page, recorded);

      await refuseAsync();

      expect((await mainProcess.readFrameInViewAtAsync(page, "globalThis.got.join(\" \")"))?.value).toBe(String.empty);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/sign-in-opener` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Sign-in opener");
      expect(await clickInFirstViewAsync(mainProcess, 50, 20)).toBe(true);
      const readPopUpAsync = (script: string): Promise<unknown> => mainProcess.application.evaluate(({ BrowserWindow }, code) =>
        BrowserWindow.getAllWindows().find(t => t.getParentWindow() !== null)?.webContents.executeJavaScript(code), script);
      await expect.poll(() => readFirstViewAsync(mainProcess, "globalThis.answer !== undefined")).toBe(true);
      await readPopUpAsync(recorded);

      await refuseAsync();

      expect(await readPopUpAsync("globalThis.got.join(\" \")")).toBe(String.empty);
      expect(await runInFirstViewAsync(mainProcess, "globalThis.popUp.postMessage(\"done\", \"*\")")).toBe(true);
      await expect.poll(() => readFirstViewAsync(mainProcess, "globalThis.popUp.closed")).toBe(true);
      expect(mainProcess.acceptFailures(/^main: \S+ Web view \d+ opened a pop-up for a page's popup request on the person's press$/)).toHaveLength(1);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a focus and a click the runtime part sends through the relay reach a field of its web view's page, while the person's focus and keys stay on their tab and the page sees no blur", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const tab = window.locator("nol-tab[data-tab-key=\"document/pages.page/1\"]");
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/focus` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Focus - - - 0");
      await tab.focus();

      await requestAsync(window, "pages.focus", { view: 0, id: "second" });
      await requestAsync(window, "pages.type", { view: 0, text: "abc" });
      await expect(view(window, 0)).toHaveText("Focus - abc second 0");
      await expect(tab).toBeFocused();
      await window.keyboard.press("x");
      await requestAsync(window, "pages.click", { view: 0, x: 60, y: 25 });
      await requestAsync(window, "pages.type", { view: 0, text: "hello" });
      await expect(view(window, 0)).toHaveText("Focus hello abc first 0");
      await expect(tab).toBeFocused();
      await window.keyboard.press("y");
      await requestAsync(window, "pages.type", { view: 0, text: "!" });

      await expect(view(window, 0)).toHaveText("Focus hello! abc first 0");
      await expect(tab).toBeFocused();
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a focus and a click the runtime part sends through the relay to a web view behind another document of its group reach its page, while the person's focus and keys stay on the document in front", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const noteKey = "document/notes.note/1";
    const note = window.locator(`nol-tab[data-tab-key="${noteKey}"]`);
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/focus` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Focus - - - 0");
      await TabDragFixture.tab(window, noteKey).click();
      await expect(window.locator("[data-fixture-content=notes-note-1]")).toBeVisible();
      await expect.poll(() => readPlacesAsync(window)).toEqual([[false, expect.anything()], [false, expect.anything()]]);
      await note.focus();

      await requestAsync(window, "pages.focus", { view: 0, id: "second" });
      await requestAsync(window, "pages.type", { view: 0, text: "abc" });
      expect(await readFirstViewAsync(mainProcess, "document.title")).toBe("Focus - abc second 0");
      await expect(note).toBeFocused();
      await window.keyboard.press("x");
      await requestAsync(window, "pages.click", { view: 0, x: 60, y: 25 });
      await requestAsync(window, "pages.type", { view: 0, text: "hello" });
      expect(await readFirstViewAsync(mainProcess, "document.title")).toBe("Focus hello abc first 0");
      await expect(note).toBeFocused();
      await window.keyboard.press("y");
      await requestAsync(window, "pages.type", { view: 0, text: "!" });

      expect(await readFirstViewAsync(mainProcess, "document.title")).toBe("Focus hello! abc first 0");
      await expect(note).toBeFocused();
      await expect.poll(() => readPlacesAsync(window)).toEqual([[false, expect.anything()], [false, expect.anything()]]);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a controlled web view behind another document of its group stays painted under it, so clicks, keys and a link click the relay sends reach pages it loads by GET and by POST", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const noteKey = "document/notes.note/1";
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      const navigations = [
        [`${origin}/focus?get`, `setTimeout(() => location.assign(${JSON.stringify(`${origin}/focus?get`)}));`],
        [`${origin}/focus?post`, `setTimeout(() => { const form = document.createElement("form"); form.method = "post"; form.action = ${JSON.stringify(`${origin}/focus?post`)}; document.body.append(form); form.submit(); });`]
      ] as const;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/focus` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Focus - - - 0");
      const pane = await window.locator("[data-fixture-content=pages-content]").boundingBox();
      await requestAsync(window, "pages.control", { view: 0, isControlled: true });
      await TabDragFixture.tab(window, noteKey).click();
      await expect(window.locator("[data-fixture-content=notes-note-1]")).toBeVisible();
      const place = pane === null ? null : { x: Math.round(pane.x), y: Math.round(pane.y), width: Math.round(pane.width), height: Math.round(pane.height) };
      await expect.poll(() => readPlacesAsync(window)).toEqual([[true, place], [false, place]]);
      const cover = await window.evaluate(key => {
        const front = document.querySelector(`[data-tab-content="${key}"]`);
        const guest = document.querySelector("webview");
        if (front === null || guest === null)
          return null;
        const outer = front.getBoundingClientRect();
        const inner = guest.getBoundingClientRect();
        const style = getComputedStyle(front);
        return { background: /^rgb\(/u.test(style.backgroundColor), opacity: style.opacity, zIndex: style.zIndex, covers: outer.left <= inner.left && outer.top <= inner.top && outer.right >= inner.right && outer.bottom >= inner.bottom };
      }, noteKey);
      expect(cover).toEqual({ background: true, opacity: "1", zIndex: "1", covers: true });

      for (const [address, script] of navigations) {
        expect(await runInFirstViewAsync(mainProcess, script)).toBe(true);
        await expect.poll(() => readFirstViewAddressAsync(mainProcess)).toEqual({ address, isLoading: false });
        await expect.poll(() => readFirstViewAsync(mainProcess, "document.title")).toBe("Focus - - - 0");
        await requestAsync(window, "pages.click", { view: 0, x: 60, y: 25 });
        await requestAsync(window, "pages.type", { view: 0, text: "ab" });
        await expect.poll(() => readFirstViewAsync(mainProcess, "document.title")).toBe("Focus ab - first 0");
        await requestAsync(window, "pages.click", { view: 0, x: 60, y: 75 });
        await expect.poll(() => readFirstViewAddressAsync(mainProcess)).toEqual({ address: `${origin}/focus?linked`, isLoading: false });
        await expect.poll(() => readFirstViewAsync(mainProcess, "document.title")).toBe("Focus - - - 0");
      }

      await requestAsync(window, "pages.control", { view: 0, isControlled: false });
      await expect.poll(() => readPlacesAsync(window)).toEqual([[false, place], [false, place]]);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a person's press that comes the moment a view's tab shows again reaches the view's page once, after the page loaded by GET or by POST behind another document and an agent's call, and after no load, as a press the page gets itself does", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const pageKey = "document/pages.page/1";
    const noteKey = "document/notes.note/1";
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      const address = JSON.stringify(`${origin}/clicks`);
      const loads = [
        `setTimeout(() => location.assign(${address}));`,
        `setTimeout(() => { const form = document.createElement("form"); form.method = "post"; form.action = ${address}; document.body.append(form); form.submit(); });`
      ];
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/clicks` })).toEqual({ kind: "Started", origin: null });
      await expect.poll(() => readFirstViewAsync(mainProcess, "document.title")).toBe("Clicks 0");
      const box = await readViewBoxAsync(window);
      const tab = await TabDragFixture.tab(window, pageKey).boundingBox();
      if (box === null || tab === null)
        throw new Error("The page's view or its tab has no box.");
      let presses = 0;

      for (const load of [...loads, ...loads, null, null]) {
        await TabDragFixture.tab(window, noteKey).click();
        await expect(window.locator("[data-fixture-content=notes-note-1]")).toBeVisible();
        if (load !== null) {
          expect(await runInFirstViewAsync(mainProcess, `globalThis.isOld = true; ${load}`)).toBe(true);
          await expect.poll(async () => await readFirstViewAsync(mainProcess, "globalThis.isOld !== true && document.readyState === \"complete\"") === true &&
            (await readFirstViewAddressAsync(mainProcess))?.isLoading === false).toBe(true);
          await requestAsync(window, "pages.control", { view: 0, isControlled: true });
          expect(await requestAsync(window, "pages.capture", 0)).toBeGreaterThan(0);
          await requestAsync(window, "pages.control", { view: 0, isControlled: false });
          presses = 0;
        }
        await pressAsTabShowsAsync(mainProcess, tab.x + tab.width / 2, tab.y + tab.height / 2, box.x + box.width / 2, box.y + box.height / 2);
        await expect.poll(() => readFirstViewAsync(mainProcess, "document.title")).toBe(`Clicks ${presses + 1}`);
        await window.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        presses += 2;
        await expect.poll(() => readFirstViewAsync(mainProcess, "document.title")).toBe(`Clicks ${presses}`);
      }
    }
    finally {
      await stopServerAsync(server);
    }
  });

  for (const isFramed of [false, true])
    test(`what the person's button does ${isFramed ? "in another site's frame" : "on a page"} right after a press the window gets comes after that press, while the window is busy: a click, a double click, a drag and the right button, alone when the press was the window's own, and not at all once the view moved${isFramed ? String.empty : " or the page scrolled"}`, async ({ mainProcess }) => {
      const window = mainProcess.window;
      const server = await startServerAsync();
      try {
        const origin = `http://${host}:${portOf(server)}`;
        const frameOrigin = `http://localhost:${portOf(server)}`;
        await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
        await CommandSearchFixture.searchAsync(window, "Open the page");
        await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
        await window.keyboard.press("Enter");
        await expect(view(window, 1)).toHaveAttribute("data-view", /./);
        await requestAsync(window, "pages.allow", [origin, frameOrigin]);
        const page = isFramed ? `${origin}/framed?${encodeURIComponent(`${frameOrigin}/pressed`)}` : `${origin}/pressed`;
        expect(await requestAsync(window, "pages.navigate", { view: 0, url: page })).toEqual({ kind: "Started", origin: null });
        const readAsync = async (script: string): Promise<unknown> => isFramed ? (await readFirstFrameAsync(mainProcess, script))?.value : readFirstViewAsync(mainProcess, script);
        await expect.poll(() => readAsync("document.title")).toBe("Pressed");
        await expect(view(window, 0)).toHaveText(isFramed ? "Framed" : "Pressed");
        const frame = isFramed ? await readFirstViewAsync(mainProcess, "(() => { const box = document.querySelector(\"iframe\").getBoundingClientRect(); return [box.left, box.top]; })()") : [0, 0];
        const [frameX, frameY] = Array.isArray(frame) ? frame.map(Number) : [];
        const box = await readViewBoxAsync(window);
        if (box === null || frameX === undefined || frameY === undefined)
          throw new Error("The page's view or its frame has no box.");
        const x = frameX + 8;
        const y = frameY + 20;
        const left = Math.ceil(box.x);
        const top = Math.ceil(box.y);
        const got = (): Promise<unknown> => readAsync("[...globalThis.got, getSelection().toString().trim()].join()");
        let scale = 1;
        const actAsync = async (inputs: readonly PastInput[], shift: number = 0): Promise<void> => {
          await readAsync("getSelection().removeAllRanges(); globalThis.got = []; 0");
          await inputPastTheWindowAsync(mainProcess, left, top, inputs, frameX * scale, frameY * scale, shift);
        };
        let moves = 0;
        const pointAsync = async (zoom: number): Promise<void> => {
          await readAsync("globalThis.isPointed = false; addEventListener('pointermove', () => { globalThis.isPointed = true; }); 0");
          await expect(async () => {
            moves += 1;
            await window.mouse.move(left + x * zoom + moves % 2, top + y * zoom);
            expect(await readAsync("globalThis.isPointed === true")).toBe(true);
          }).toPass({ timeout: 20000 });
        };
        await pointAsync(1);

        await actAsync([new PastInput(true, "mouseDown", x, y), new PastInput(false, "mouseUp", x, y)]);
        await expect.poll(got).toBe("mousedown 8,20,mouseup 8,20,click 8,20,");
        await actAsync([new PastInput(true, "mouseDown", x, y), new PastInput(false, "mouseUp", x, y), new PastInput(true, "mouseDown", x, y, "left", 2), new PastInput(false, "mouseUp", x, y, "left", 2)]);
        await expect.poll(got).toBe("mousedown 8,20,mouseup 8,20,click 8,20,mousedown 8,20,mouseup 8,20,click 8,20,dblclick 8,20,one");
        await actAsync([new PastInput(true, "mouseDown", x, y), new PastInput(false, "mouseMove", x + 40, y), new PastInput(false, "mouseMove", x + 200, y), new PastInput(false, "mouseUp", x + 200, y)]);
        await expect.poll(got).toMatch(/^mousedown 8,20,mouseup 208,20,click 208,20,o?ne two three/u);
        await actAsync([new PastInput(true, "mouseDown", x, y, "right"), new PastInput(false, "mouseUp", x, y, "right")]);
        await expect.poll(got).toMatch(process.platform === "win32" ? /^mousedown 8,20,mouseup 8,20,auxclick 8,20,contextmenu 8,20,/u : /^mousedown 8,20,contextmenu 8,20,mouseup 8,20,auxclick 8,20,/u);
        await actAsync([new PastInput(true, "mouseDown", x, y)]);
        await expect.poll(got).toBe("mousedown 8,20,");
        await readAsync("globalThis.got = []; 0");
        await window.mouse.move(left + x, top + y);
        await window.mouse.up();
        await expect.poll(got).toBe("mouseup 8,20,click 8,20,");
        await actAsync([new PastInput(true, "mouseUp", 5 - left, 5 - top), new PastInput(false, "mouseDown", x, y), new PastInput(false, "mouseUp", x, y)]);
        await expect.poll(got).toBe("mousedown 8,20,mouseup 8,20,click 8,20,");
        const own = new PastInput(true, "mouseUp", 5 - left, 5 - top);
        const click = [new PastInput(false, "mouseDown", x, y), new PastInput(false, "mouseUp", x, y)];
        const moved = 24;
        for (const press of [own, new PastInput(true, "mouseDown", x + 40, y)]) {
          if (press !== own)
            await window.evaluate(shift => addEventListener("mousedown", () => {
              Object.assign(document.querySelector<HTMLElement>("webview")?.style ?? {}, { position: "relative", left: `${String(shift)}px` });
            }, { capture: true, once: true }), moved);
          await actAsync([press, ...press === own ? [new PastInput(false, "mouseDown", x + 40, y)] : [], new PastInput(false, "mouseUp", x + 40, y)], moved);
          await expect.poll(async () => (await readViewBoxAsync(window))?.x).toBe(box.x + moved);
          await inputPastTheWindowAsync(mainProcess, left + moved, top, [new PastInput(true, "mouseUp", 5 - left - moved, 5 - top), ...click], frameX, frameY, moved);
          await expect.poll(got).toBe("mousedown 8,20,mouseup 8,20,click 8,20,");
          await actAsync([own]);
          await expect.poll(async () => (await readViewBoxAsync(window))?.x).toBe(box.x);
        }
        if (!isFramed) {
          await readAsync("document.body.style.height = '900vh'; 0");
          await expect(async () => {
            await scrollFirstViewAsync(mainProcess, 40);
            await expect.poll(() => readAsync("scrollY"), { timeout: 1000 }).toBeGreaterThan(0);
          }).toPass({ timeout: 20000 });
          await readAsync("scrollTo(0, 0); 0");
          await holdAnswersAsync(mainProcess);
          await actAsync([own, new PastInput(false, "mouseDown", x + 40, y), new PastInput(false, "mouseUp", x + 40, y)]);
          await scrollFirstViewAsync(mainProcess, 40);
          await expect.poll(() => readAsync("scrollY")).toBeGreaterThan(0);
          await letAnswersGoAsync(mainProcess);
          await inputPastTheWindowAsync(mainProcess, left, top, [own, ...click], frameX, frameY, 0);
          await expect.poll(got).toBe("mousedown 8,20,mouseup 8,20,click 8,20,");
          await readAsync("scrollTo(0, 0); document.body.style.height = '100vh'; 0");
        }
        const zoom = 1.25;
        scale = zoom;
        await zoomFirstViewAsync(mainProcess, zoom);
        await pointAsync(zoom);
        await actAsync([new PastInput(true, "mouseDown", x * zoom, y * zoom), new PastInput(false, "mouseUp", x * zoom, y * zoom)]);
        await expect.poll(got).toBe("mousedown 8,20,mouseup 8,20,click 8,20,");
      }
      finally {
        await stopServerAsync(server);
      }
    });

  test("an agent's click made while a click of the person is held reaches the page after it, each at its own point", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/clicks` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Clicks 0");
      await expect.poll(async () => {
        await requestAsync(window, "pages.click", { view: 0, x: 60, y: 120 });
        return await view(window, 0).textContent();
      }).not.toBe("Clicks 0");
      const box = await readViewBoxAsync(window);
      if (box === null)
        throw new Error("The page's view has no box.");
      expect(await runInFirstViewAsync(mainProcess, "globalThis.got = []; for (const type of ['mousedown', 'mouseup']) addEventListener(type, event => globalThis.got.push(`${type} ${event.clientX}`)); true")).toBe(true);

      await holdAnswersAsync(mainProcess);
      const left = Math.ceil(box.x);
      const top = Math.ceil(box.y);
      await inputPastTheWindowAsync(mainProcess, left, top, [new PastInput(true, "mouseUp", 5 - left, 5 - top), new PastInput(false, "mouseDown", 30, 50), new PastInput(false, "mouseUp", 30, 50)], 0, 0, 0);
      const clicking = requestAsync(window, "pages.click", { view: 0, x: 60, y: 120 });
      await requestAsync(window, "pages.focus", { view: 0, id: "none" });
      await expect.poll(() => readFirstViewAsync(mainProcess, "globalThis.got.join()")).toBe(String.empty);
      await letAnswersGoAsync(mainProcess);
      await clicking;

      await expect.poll(() => readFirstViewAsync(mainProcess, "globalThis.got.join()")).toBe("mousedown 30,mouseup 30,mousedown 60,mouseup 60");
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a click that the app sends on into a scaled frame of another site reaches it once, whether the window or the frame got its press, and so does the next one", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      const frameOrigin = `http://localhost:${portOf(server)}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin, frameOrigin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/framed?${encodeURIComponent(`${frameOrigin}/pressed`)}` })).toEqual({ kind: "Started", origin: null });
      const readAsync = async (script: string): Promise<unknown> => (await readFirstFrameAsync(mainProcess, script))?.value;
      await expect.poll(() => readAsync("document.title")).toBe("Pressed");
      const frame = await readFirstViewAsync(mainProcess, "(() => { const frame = document.querySelector('iframe'); Object.assign(frame.style, { transformOrigin: '0 0', transform: 'scale(0.75)' }); const box = frame.getBoundingClientRect(); return [box.left, box.top]; })()");
      const [frameX, frameY] = Array.isArray(frame) ? frame.map(Number) : [];
      const box = await readViewBoxAsync(window);
      if (box === null || frameX === undefined || frameY === undefined)
        throw new Error("The page's view or its frame has no box.");
      const left = Math.ceil(box.x);
      const top = Math.ceil(box.y);
      const x = frameX + 30;
      const y = frameY + 15;
      await readAsync("addEventListener('pointermove', () => { globalThis.isPointed = true; }); 0");
      let moves = 0;
      await expect(async () => {
        moves += 1;
        await window.mouse.move(left + x + moves % 2, top + y);
        expect(await readAsync("globalThis.isPointed === true")).toBe(true);
      }).toPass({ timeout: 20000 });

      for (const presses of [[new PastInput(true, "mouseDown", x, y)], [new PastInput(true, "mouseUp", 5 - left, 5 - top), new PastInput(false, "mouseDown", x, y)]]) {
        await readAsync("globalThis.got = []; 0");
        await inputPastTheWindowAsync(mainProcess, left, top, [...presses, new PastInput(false, "mouseUp", x, y)], x - 40, y - 20, 0);
        await expect.poll(() => readAsync("globalThis.got.join()")).toBe("mousedown 40,20,mouseup 40,20,click 40,20");
      }
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a drag that starts with a press the app sends on and ends over another site's frame gives its release to the page that got the press, also while that page is busy", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      const frameOrigin = `http://localhost:${portOf(server)}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin, frameOrigin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/framed?${encodeURIComponent(`${frameOrigin}/pressed`)}` })).toEqual({ kind: "Started", origin: null });
      await expect.poll(async () => (await readFirstFrameAsync(mainProcess, "document.title"))?.value).toBe("Pressed");
      await expect(view(window, 0)).toHaveText("Framed");
      const box = await readViewBoxAsync(window);
      if (box === null)
        throw new Error("The page's view has no box.");
      const left = Math.ceil(box.x);
      const top = Math.ceil(box.y);
      await readFirstViewAsync(mainProcess, "globalThis.got = []; for (const type of ['mousedown', 'mouseup']) addEventListener(type, event => globalThis.got.push(`${type} ${event.clientX},${event.clientY}`)); addEventListener('pointermove', () => { globalThis.isPointed = true; }); addEventListener('mousedown', () => { const until = performance.now() + 2000; while (performance.now() < until) continue; }); 0");
      let moves = 0;
      await expect(async () => {
        moves += 1;
        await window.mouse.move(left + 8 + moves % 2, top + 20);
        expect(await readFirstViewAsync(mainProcess, "globalThis.isPointed === true")).toBe(true);
      }).toPass({ timeout: 20000 });
      await mainProcess.application.evaluate(({ webContents }) => {
        const [guest] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
        Object.assign(globalThis, { hasPress: false });
        guest?.on("before-mouse-event", (event, input) => {
          if (input.type === "mouseDown" && !event.defaultPrevented)
            Object.assign(globalThis, { hasPress: true });
        });
      });

      await inputPastTheWindowAsync(mainProcess, left, top, [new PastInput(true, "mouseDown", 8, 20)], 0, 0, 0);
      await expect.poll(() => mainProcess.application.evaluate(() => Reflect.get(globalThis, "hasPress"))).toBe(true);
      await inputPastTheWindowAsync(mainProcess, left, top, [new PastInput(false, "mouseMove", 20, 60), new PastInput(false, "mouseUp", 20, 60)], 0, 0, 0);

      await expect.poll(() => readFirstViewAsync(mainProcess, "globalThis.got.join()")).toBe("mousedown 8,20,mouseup 20,60");
      expect((await readFirstFrameAsync(mainProcess, "globalThis.got.join()"))?.value).toBe(String.empty);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("the person's next click reaches the page at its own point, after the one before it, though it comes before the release the app sends on has gone in", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/pressed` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Pressed");
      const box = await readViewBoxAsync(window);
      if (box === null)
        throw new Error("The page's view has no box.");
      const left = Math.ceil(box.x);
      const top = Math.ceil(box.y);
      await readFirstViewAsync(mainProcess, "addEventListener('pointermove', () => { globalThis.isPointed = true; }); 0");
      let moves = 0;
      await expect(async () => {
        moves += 1;
        await window.mouse.move(left + 8 + moves % 2, top + 20);
        expect(await readFirstViewAsync(mainProcess, "globalThis.isPointed === true")).toBe(true);
      }).toPass({ timeout: 20000 });

      await holdSentReleaseAsync(mainProcess);
      await inputPastTheWindowAsync(mainProcess, left, top, [new PastInput(true, "mouseUp", 5 - left, 5 - top), new PastInput(false, "mouseDown", 8, 20), new PastInput(false, "mouseUp", 8, 20)], 0, 0, 0);
      await expect.poll(() => mainProcess.application.evaluate(() => Reflect.get(globalThis, "isReleaseHeld"))).toBe(true);
      await inputPastTheWindowAsync(mainProcess, left, top, [new PastInput(false, "mouseDown", 48, 20), new PastInput(false, "mouseUp", 48, 20)], 0, 0, 0);
      await mainProcess.application.evaluate(() => {
        Reflect.get(globalThis, "letReleaseGo")();
      });

      await expect.poll(() => readFirstViewAsync(mainProcess, "globalThis.got.join()")).toBe("mousedown 8,20,mouseup 8,20,click 8,20,mousedown 48,20,mouseup 48,20,click 48,20");
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a tab gives the keyboard back to its page or to the control beside it, whichever the person was in last, and to its page when they were in neither, on a click and on the keys that switch tabs", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const pageKey = "document/pages.page/1";
    const noteKey = "document/notes.note/1";
    const address = window.locator("[data-fixture-content=pages-address]");
    const focused = (): Promise<string> => window.evaluate(() => {
      const active = document.activeElement;
      return active?.classList.contains("nol-web-view-guest") === true ? "page" : active?.getAttribute("aria-label") ?? active?.tagName ?? "none";
    });
    const leaveAsync = async (): Promise<void> => {
      await TabDragFixture.tab(window, noteKey).click();
      await expect(window.locator("[data-fixture-content=notes-note-1]")).toBeVisible();
      await expect.poll(focused).not.toBe("page");
    };
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/focus` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Focus - - - 0");
      const box = await readViewBoxAsync(window);
      if (box === null)
        throw new Error("The page's view has no box.");

      await leaveAsync();
      await TabDragFixture.tab(window, pageKey).click();
      await expect.poll(focused, { message: "A page nobody was in yet didn't get the keyboard." }).toBe("page");

      await address.click();
      await expect(address).toBeFocused();
      await window.mouse.click(box.x + 60, box.y + 25);
      await expect.poll(focused).toBe("page");
      await leaveAsync();
      await TabDragFixture.tab(window, pageKey).click();
      await expect.poll(focused, { message: "A click on the tab didn't give the page the keyboard back." }).toBe("page");
      await window.keyboard.type("a");
      await expect.poll(() => readFirstViewAsync(mainProcess, "document.querySelector(\"#first\").value"), { message: "The page's field didn't hear the key." }).toBe("a");

      await leaveAsync();
      await window.keyboard.press("Control+Shift+Tab");
      await expect.poll(focused, { message: "The key that switches tabs didn't give the page the keyboard back." }).toBe("page");

      await address.click();
      await leaveAsync();
      await TabDragFixture.tab(window, pageKey).click();
      await expect(address, "The field the person was in last didn't get the keyboard back.").toBeFocused();
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("the person's click into a view once its tab shows again, on a page that loaded behind another document, and the typing once the keyboard's focus is in the page's field, all reach the page, each of thirty times", async ({ mainProcess }) => {
    test.setTimeout(240_000);
    const window = mainProcess.window;
    const pageKey = "document/pages.page/1";
    const noteKey = "document/notes.note/1";
    const rounds = 30;
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);
      const box = await readViewBoxAsync(window);
      if (box === null)
        throw new Error("The page's view has no box.");
      const record = await PressRecordFixture.startAsync(mainProcess);
      const losses: string[] = [];
      let lostPresses = 0;
      let lostKeys = 0;
      const blurs: number[] = [];
      for (let round = 0; round < rounds; round++) {
        await record.clearAsync();
        await TabDragFixture.tab(window, noteKey).click();
        await expect(window.locator("[data-fixture-content=notes-note-1]")).toBeVisible();
        expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/field?${String(round)}` })).toEqual({ kind: "Started", origin: null });
        await expect.poll(() => readFirstViewAsync(mainProcess, "document.readyState === \"complete\" && globalThis.pressed === false")).toBe(true);
        await TabDragFixture.tab(window, pageKey).click();
        await expect(window.locator("webview").first()).toBeVisible();
        const pressedAt = Date.now();
        await window.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        await expect.poll(() => readFirstViewAsync(mainProcess, "globalThis.pressed === true && document.hasFocus() && document.activeElement === document.querySelector(\"input\")"), { timeout: 5000 }).toBe(true).catch(() => undefined);
        await expect.poll(() => mainProcess.readKeyboardFrameAsync(), { timeout: 5000 }).toBe(`${origin}/field?${String(round)}`).catch(() => undefined);
        await window.keyboard.type("kept");
        await expect.poll(() => readFirstViewAsync(mainProcess, "document.querySelector(\"input\").value"), { timeout: 5000 }).toBe("kept").catch(() => undefined);
        const isPressed = await readFirstViewAsync(mainProcess, "globalThis.pressed") === true;
        const isTyped = await readFirstViewAsync(mainProcess, "document.querySelector(\"input\").value") === "kept";
        lostPresses += isPressed ? 0 : 1;
        lostKeys += isPressed && !isTyped ? 1 : 0;
        if (!isPressed || !isTyped)
          losses.push(`Round ${String(round)}, times in ms from the press: ${await record.readAsync(pressedAt)}`);
        blurs.push(Number(await readFirstViewAsync(mainProcess, "globalThis.blurs")));
      }

      expect(`${String(lostPresses)} lost presses, ${String(lostKeys)} lost keys of ${String(rounds)}`, losses.join("\n")).toBe(`0 lost presses, 0 lost keys of ${String(rounds)}`);
      expect(blurs.filter(t => t > 2)).toEqual([]);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a module's web view behind another document of its group keeps its page, takes the runtime part's relayed calls, stays out of sight, and shows the same page with what was typed when its tab comes back, where it takes relayed calls again", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const pageKey = "document/pages.page/1";
    const noteKey = "document/notes.note/1";
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      expect(await TabDragFixture.tabKeysOf(TabDragFixture.groupOf(window, pageKey))).toContain(noteKey);
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/type` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Type 0");
      await requestAsync(window, "pages.type", { view: 0, text: "héllo" });
      await expect(view(window, 0)).toHaveText("Type héllo 0");
      expect(await runInFirstViewAsync(mainProcess, "globalThis.keptPage = true;")).toBe(true);
      const ids = await readViewIdsAsync(mainProcess);

      await TabDragFixture.tab(window, noteKey).click();
      await expect(window.locator("[data-fixture-content=notes-note-1]")).toBeVisible();
      await expect.poll(() => readPlacesAsync(window)).toEqual([[false, expect.anything()], [false, expect.anything()]]);
      expect(await requestAsync(window, "pages.type", { view: 0, text: " again" })).toBeNull();
      const behind = await readFirstViewAsync(mainProcess, "[document.querySelector(\"input\").value, globalThis.keptPage === true]");
      await TabDragFixture.tab(window, pageKey).click();

      expect(behind).toEqual(["héllo again", true]);
      await expect(view(window, 0)).toHaveText(/^Type héllo again \d+$/);
      await expect.poll(() => readPlacesAsync(window)).toEqual([[true, expect.anything()], [false, expect.anything()]]);
      expect(await readFirstViewAsync(mainProcess, "[document.querySelector(\"input\").value, globalThis.keptPage === true]")).toEqual(["héllo again", true]);
      expect(await readViewIdsAsync(mainProcess)).toEqual(ids);
      expect(await requestAsync(window, "pages.type", { view: 0, text: "!" })).toBeNull();
      await expect(view(window, 0)).toHaveText(/^Type héllo again! \d+$/);
      expect(await requestAsync(window, "pages.capture", 0)).toBeGreaterThan(0);
      expect(await eventsAsync(window)).not.toEqual(expect.arrayContaining([expect.stringMatching(/ (Closed|Unavailable)$/)]));
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a module's web view binds again and answers the runtime part's relayed calls after its tab moves to another group, into a dialog and back, and after its view moves to another dock, each time showing the page it showed with what was typed and its scroll, and with its script's state unless it was in the dialog", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const pageKey = "document/pages.page/1";
    const noteKey = "document/notes.note/1";
    const sideKey = "view/pages.side/1";
    const shown = window.getByRole("dialog");
    const side = window.locator(`[data-tab-content="${sideKey}"] [data-fixture-content=pages-view-0]`);
    const typeAsync = async (index: number, url: string, text: string): Promise<void> => {
      await runInViewAtAsync(mainProcess, url, "document.querySelector(\"input\").select(); globalThis.kept = true; scrollTo(0, 1200);");
      expect(await requestAsync(window, "pages.type", { view: index, text })).toBeNull();
      await expect.poll(() => runInViewAtAsync(mainProcess, url, formScript)).toEqual([text, 1200, true]);
      await expect.poll(() => holdsPageStateAsync(mainProcess, url, text)).toBe(true);
    };
    const restoredAsync = async (id: string | null, url: string, text: string, isSame: boolean = false): Promise<void> => {
      try {
        await expect.poll(() => runInViewAtAsync(mainProcess, url, formScript)).toEqual([text, 1200, isSame]);
      }
      catch (error) {
        throw new Error(`${String(error)}\nThe main process said of web views' scroll:\n${mainProcess.diagnostics.join("\n")}`, { cause: error });
      }
      await expect.poll(() => WebViewLookFixture.isSeenAsync(window, id), { message: `the view is seen again with "${text}"` }).toBe(true);
    };
    const runAsync = async (title: string): Promise<void> => {
      await CommandSearchFixture.searchAsync(window, title);
      await window.keyboard.press("Enter");
    };
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      const [pageUrl, sideUrl] = [`${origin}/form?page&manual`, `${origin}/form?side`];
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await runAsync("Open the page");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: pageUrl })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Form");
      const pageId = await view(window, 0).getAttribute("data-view");
      await typeAsync(0, pageUrl, "before");

      await TabDragFixture.dragOntoPlateAsync(window, pageKey, noteKey, "Right");
      await window.mouse.up();
      await expect.poll(() => TabDragFixture.tabKeysOf(TabDragFixture.groupOf(window, pageKey))).toEqual([pageKey]);
      await restoredAsync(pageId, pageUrl, "before", true);
      await typeAsync(0, pageUrl, "group");

      await runAsync("Show the page in a dialog");
      await expect(shown.locator("[data-fixture-content=pages-view-0]")).toHaveText("Form");
      await restoredAsync(pageId, pageUrl, "group");
      await typeAsync(0, pageUrl, "dialog");
      await shown.getByRole("button", { name: "Close" }).click();
      await expect(shown).toHaveCount(0);
      await restoredAsync(pageId, pageUrl, "dialog");
      await typeAsync(0, pageUrl, "back");

      await runAsync("Open the side page");
      await expect(side).toHaveAttribute("data-view", /./);
      await expect(window.locator(`nol-tab-group[data-side=Bottom] nol-tab[data-tab-key="${sideKey}"]`)).toHaveCount(0);
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 2, url: sideUrl })).toEqual({ kind: "Started", origin: null });
      await expect(side).toHaveText("Form");
      const sideId = await side.getAttribute("data-view");
      await typeAsync(2, sideUrl, "docked");
      await TabDragFixture.tab(window, sideKey).focus();
      await window.keyboard.press("Shift+F10");
      await window.getByRole("menuitem", { name: "Dock", exact: true }).click();
      await window.getByRole("menuitem", { name: "Dock at the bottom" }).click();
      await expect(window.locator(`nol-tab-group[data-side=Bottom] nol-tab[data-tab-key="${sideKey}"]`)).toHaveCount(1);
      await restoredAsync(sideId, sideUrl, "docked", true);
      await typeAsync(2, sideUrl, "bottom");

      expect(await requestAsync(window, "pages.capture", 2)).toBeGreaterThan(0);
      expect(await requestAsync(window, "pages.capture", 0)).toBeGreaterThan(0);
      expect(mainProcess.failures.filter(t => / was refused, /.test(t))).toEqual([]);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a restored page that finishes loading while its view has no size yet is scrolled back once the view gets one", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const shown = window.getByRole("dialog");
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      const pageUrl = `${origin}/form?page&manual`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: pageUrl })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Form");
      await runInViewAtAsync(mainProcess, pageUrl, "globalThis.kept = true; scrollTo(0, 1200);");
      await expect.poll(() => runInViewAtAsync(mainProcess, pageUrl, formScript)).toEqual(["", 1200, true]);

      await window.evaluate(() => {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync("dialog webview, [role=dialog] webview { width: 0 !important; height: 0 !important; min-width: 0 !important; min-height: 0 !important; flex: none !important; }");
        document.adoptedStyleSheets.push(sheet);
      });
      await CommandSearchFixture.searchAsync(window, "Show the page in a dialog");
      await window.keyboard.press("Enter");
      await expect(shown.locator("[data-fixture-content=pages-view-0]")).toHaveText("Form");
      await expect.poll(() => runInViewAtAsync(mainProcess, pageUrl, "[document.readyState, innerWidth, innerHeight, scrollY, globalThis.kept === true]")).toEqual(["complete", 0, 0, 0, false]);

      await window.evaluate(() => {
        document.adoptedStyleSheets.pop();
      });
      await expect.poll(() => runInViewAtAsync(mainProcess, pageUrl, formScript)).toEqual(["", 1200, false]);
      expect(mainProcess.diagnostics).toEqual([]);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a module's web view zooms on the person's keys, alone and across its navigations, reports each zoom to the window part, and finds in its page", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const mod = process.platform === "darwin" ? "meta" : "control";
    const server = await startServerAsync();
    try {
      const port = portOf(server);
      const origin = `http://${host}:${port}`;
      const otherSite = `http://localhost:${port}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin, otherSite]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/first` })).toEqual({ kind: "Started", origin: null });
      expect(await requestAsync(window, "pages.navigate", { view: 1, url: `${origin}/second` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("First page");
      await expect(view(window, 1)).toHaveText("Second page");

      await pressInFirstViewAsync(mainProcess, "=", [mod]);
      await expect(view(window, 0)).toHaveAttribute("data-zoom", "1.1");
      await pressInFirstViewAsync(mainProcess, "=", [mod]);
      await expect(view(window, 0)).toHaveAttribute("data-zoom", "1.25");
      expect(await readZoomsAsync(mainProcess)).toEqual([1.25, 1]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/second` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Second page");
      expect(await readZoomsAsync(mainProcess)).toEqual([1.25, 1]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${otherSite}/first` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("First page");
      expect(await readZoomsAsync(mainProcess)).toEqual([1.25, 1]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/second` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Second page");
      expect(await readZoomsAsync(mainProcess)).toEqual([1.25, 1]);
      await expect(view(window, 0)).toHaveAttribute("data-zoom", "1.25");
      await pressInFirstViewAsync(mainProcess, "0", [mod]);
      await expect(view(window, 0)).toHaveAttribute("data-zoom", "1");
      expect(await readZoomsAsync(mainProcess)).toEqual([1, 1]);
      await expect(view(window, 1)).toHaveAttribute("data-zoom", String.empty);

      await pressInFirstViewAsync(mainProcess, "F7");
      await expect(view(window, 0)).toHaveAttribute("data-found", "1 1");
      await pressInFirstViewAsync(mainProcess, "F8");
      await expect(view(window, 0)).toHaveAttribute("data-found", "2 1");
      await pressInFirstViewAsync(mainProcess, "F9");
      await expect(view(window, 0)).toHaveAttribute("data-found", "2 2");
      await pressInFirstViewAsync(mainProcess, "F9");
      await expect(view(window, 0)).toHaveAttribute("data-found", "2 1");
      await pressInFirstViewAsync(mainProcess, "F9", ["shift"]);
      await expect(view(window, 0)).toHaveAttribute("data-found", "2 2");
      await pressInFirstViewAsync(mainProcess, "F7", ["shift"]);
      await expect(view(window, 0)).toHaveAttribute("data-found", "0 0", { timeout: 5_000 });
      await expect(window.locator("[data-fixture-content=pages-failure]")).toHaveText(String.empty);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a module's web view opens each page at its host's zoom from its first frame, and the reset key goes to the usual zoom", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const mod = process.platform === "darwin" ? "meta" : "control";
    const server = await startServerAsync();
    try {
      const port = portOf(server);
      const origin = `http://${host}:${port}`;
      const otherSite = `http://localhost:${port}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      const sameSite = `http://a.localhost:${port}`;
      const itsOtherHost = `http://b.a.localhost:${port}`;
      await requestAsync(window, "pages.allow", [origin, otherSite, sameSite, itsOtherHost]);
      const base = await mainProcess.application.evaluate(({ screen }) => screen.getPrimaryDisplay().scaleFactor);
      const expectFramesAsync = async (site: string, kind: string, factor: number): Promise<void> => {
        const start = `${new URL(site).hostname} ${kind} `;
        await expect(view(window, 0)).toHaveText(new RegExp(`^${RegExp.escape(start)}\\[`));
        const text = await view(window, 0).textContent() ?? String.empty;
        const seen = (JSON.parse(text.slice(start.length)) as number[]).map(t => Math.round(t / base * 100) / 100);
        expect(start + seen.join(" ")).toBe(start + Array.from({ length: 12 }, () => factor).join(" "));
      };
      const navigateAsync = async (index: number, url: string): Promise<void> => {
        expect(await requestAsync(window, "pages.navigate", { view: index, url })).toEqual({ kind: "Started", origin: null });
      };
      await pressInFirstViewAsync(mainProcess, "F7", [mod]);
      await expect(window.locator("[data-fixture-content=pages-failure]")).toHaveAttribute("data-layer", "zooms");
      expect(await readZoomsAsync(mainProcess)).toEqual([1, 1]);

      await navigateAsync(0, `${otherSite}/frames`);
      await expectFramesAsync(otherSite, "navigate", 1.5);
      await navigateAsync(1, `${otherSite}/second`);
      await expect(view(window, 1)).toHaveText("Second page");
      expect(await readZoomsAsync(mainProcess)).toEqual([1.5, 1.5]);
      await navigateAsync(0, `${origin}/second`);
      await expect(view(window, 0)).toHaveText("Second page");
      for (const [zoomed, usual] of [[otherSite, origin], [sameSite, itsOtherHost]] as const)
        for (let round = 0; round < 5; round++) {
          await navigateAsync(0, `${zoomed}/frames?${round}`);
          await expectFramesAsync(zoomed, "navigate", 1.5);
          await navigateAsync(0, `${usual}/frames?to=${encodeURIComponent(`${zoomed}/frames?${round}`)}`);
          await expectFramesAsync(usual, "navigate", 1.25);
          expect(await clickInFirstViewAsync(mainProcess, 20, 20)).toBe(true);
          await expectFramesAsync(zoomed, "navigate", 1.5);
          await goBackInFirstViewAsync(mainProcess);
          await expectFramesAsync(usual, "back_forward", 1.25);
        }
      for (const key of ["0", "num0"]) {
        await navigateAsync(0, `${origin}/first`);
        await expect(view(window, 0)).toHaveText("First page");
        expect(await readZoomsAsync(mainProcess)).toEqual([1.25, 1.5]);
        await navigateAsync(0, `${otherSite}/second`);
        await expect(view(window, 0)).toHaveText("Second page");
        await expect(view(window, 0)).toHaveAttribute("data-zoom", "1.5");
        await pressInFirstViewAsync(mainProcess, key, [mod]);
        await expect(view(window, 0)).toHaveAttribute("data-zoom", "1.25");
      }
      await expect(window.locator("[data-fixture-content=pages-failure]")).toHaveText(String.empty);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a module's web view reports its page's icon to the window part, scaled to at most 64 pixels, again when the page changes it, none for a page without one, and never fetches an icon from another loopback origin", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const port = portOf(server);
      const origin = `http://${host}:${port}`;
      const otherSite = `http://localhost:${port}`;
      iconRequests.length = 0;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);

      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/icon` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveAttribute("data-icons", "png ");
      expect(await readIconSizeAsync(window)).toBe("64x64");

      await mainProcess.application.evaluate(({ webContents }) => webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[0]
        ?.executeJavaScript("document.querySelector(\"link\").href = \"/small.png\""));
      await expect(view(window, 0)).toHaveAttribute("data-icons", "png png ");
      expect(await readIconSizeAsync(window)).toBe("16x16");

      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/first` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveAttribute("data-icons", "png png none ");

      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/foreign-icon?${encodeURIComponent(otherSite)}` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveAttribute("data-icons", "png png none png ");
      expect(await readIconSizeAsync(window)).toBe("16x16");
      expect(iconRequests.filter(t => t.startsWith("localhost"))).toEqual([]);
      await expect(window.locator("[data-fixture-content=pages-failure]")).toHaveText(String.empty);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a web view reports the default icon on reload and the next page without an icon link", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync(true);
    try {
      const address = `${host}:${portOf(server)}`;
      const origin = `http://${address}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);

      await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/first` });
      await expect(view(window, 0)).toHaveAttribute("data-icons", "png ");
      await mainProcess.application.evaluate(({ webContents }, url) => {
        const guest = webContents.getAllWebContents().find(t => t.getType() === "webview" && t.getURL() === url);
        if (!guest)
          throw new Error("The first page has no guest.");
        guest.reload();
      }, `${origin}/first`);
      await expect(view(window, 0)).toHaveAttribute("data-icons", "png png ");
      await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/second` });
      await expect(view(window, 0)).toHaveAttribute("data-icons", "png png png ");
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a web view reports the default icon again when its page crashes and is loaded or reloaded", async ({ mainProcess }) => {
    await mainProcess.stopTracingAsync();
    const window = mainProcess.window;
    const server = await startServerAsync(true);
    try {
      const origin = `http://${host}:${portOf(server)}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);
      await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/first` });
      await expect(view(window, 0)).toHaveAttribute("data-icons", "png ");
      await expect.poll(() => isFirstViewLoadingAsync(mainProcess)).toBe(false);

      expect(await crashFirstViewAsync(mainProcess)).toBe(true);
      await expect(view(window, 0)).toHaveAttribute("data-event", "Crashed");
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/first` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveAttribute("data-icons", "png png ");
      await expect.poll(() => isFirstViewLoadingAsync(mainProcess)).toBe(false);

      expect(await crashFirstViewAsync(mainProcess)).toBe(true);
      await expect(view(window, 0)).toHaveAttribute("data-event", "Crashed");
      await mainProcess.application.evaluate(({ webContents }, url) => {
        const guest = webContents.getAllWebContents().find(t => t.getType() === "webview" && t.getURL() === url);
        if (!guest)
          throw new Error("The first page has no guest.");
        guest.reload();
      }, `${origin}/first`);
      await expect(view(window, 0)).toHaveAttribute("data-icons", "png png png ");
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a web view resolves a relative icon link when Chromium sends no icon report", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const address = `${host}:${portOf(server)}`;
      const origin = `http://${address}`;
      iconRequests.length = 0;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);
      await expect.poll(() => mainProcess.application.evaluate(({ webContents }) => {
        const [guest] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
        if (!guest?.listenerCount("page-favicon-updated"))
          return false;
        guest.removeAllListeners("page-favicon-updated");
        return true;
      })).toBe(true);

      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/first` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveAttribute("data-icons", "none ");

      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/icon-of?small.png` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveAttribute("data-icons", "none png ");
      expect(iconRequests).toEqual([`${address}/small.png`]);
      expect(await readIconSizeAsync(window)).toBe("16x16");

      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/icon-of?/small.png` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveAttribute("data-icons", "none png png ");
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a module's web view reads an SVG icon without credentials and scales it to the tab size", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      iconRequests.length = 0;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);

      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/vector-page` })).toEqual({ kind: "Started", origin: null });
      await expect.poll(() => iconRequests.length).toBeGreaterThan(0);
      expect(iconRequests).toEqual(["anonymous"]);
      await expect(view(window, 0)).toHaveAttribute("data-icons", "png ");
      expect(await readIconSizeAsync(window)).toBe("64x32");
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a module's web view decodes an ICO icon, and reports none for an icon over 1 MB, one that redirects, without following it, or one whose answer is a failure", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      iconRequests.length = 0;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);
      const shown: string[] = [];

      for (const icon of ["/huge.png", "/moved.png", "/missing.png"]) {
        expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/icon-of?/icon.ico` })).toEqual({ kind: "Started", origin: null });
        shown.push("png");
        await expect(view(window, 0)).toHaveAttribute("data-icons", `${shown.join(" ")} `);
        expect(await readIconSizeAsync(window)).toBe("1x1");
        expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/icon-of?${icon}` })).toEqual({ kind: "Started", origin: null });
        shown.push("none");
        await expect(view(window, 0)).toHaveAttribute("data-icons", `${shown.join(" ")} `);
      }

      expect(iconRequests.filter(t => t !== "/icon.ico")).toEqual(["/huge.png", "/moved.png", "/missing.png"]);
      await expect(window.locator("[data-fixture-content=pages-failure]")).toHaveText(String.empty);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a module's layer draws its own element over its live web view in the window's page, within the view's box, in the window's theme and in forced colours, lets the person's clicks through to the page, stays under the window's own overlays, and closes with the view", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const tab = window.locator("nol-tab[data-tab-key=\"document/pages.page/1\"]");
    const mark = window.locator("[data-fixture-content=pages-mark]");
    const server = await startServerAsync();
    try {
      const port = portOf(server);
      const origin = `http://${host}:${port}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/clicks` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Clicks 0");

      await expect.poll(async () => {
        await clickInFirstViewAsync(mainProcess, 30, 50);
        return await view(window, 0).textContent();
      }).not.toBe("Clicks 0");
      const clicks = Number((await view(window, 0).textContent())?.replace("Clicks ", String.empty));
      await pressInFirstViewAsync(mainProcess, "F8", ["shift"]);
      await expect(window.locator("[data-fixture-content=pages-failure]")).toHaveAttribute("data-layer", "open");
      await expect(mark).toHaveText("Mark");
      const viewBox = await readViewBoxAsync(window);
      if (Object.isNull(viewBox))
        throw new Error("The view has no element in the window.");
      const look = await mark.evaluate((t, [left, top]) => {
        const rem = Number.parseFloat(getComputedStyle(t.ownerDocument.documentElement).fontSize);
        const rect = t.getBoundingClientRect();
        const center = t.ownerDocument.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
        return {
          box: [(rect.left - left) / rem, (rect.top - top) / rem, rect.width / rem, rect.height / rem],
          pointer: getComputedStyle(t).pointerEvents,
          atCenter: center?.closest("webview")?.tagName ?? null
        };
      }, [viewBox.x, viewBox.y] as const);

      expect(look).toEqual({ box: [1.25, 2.5, 10, 3], pointer: "none", atCenter: "WEBVIEW" });
      await window.mouse.click(viewBox.x + 30, viewBox.y + 50);
      await expect(view(window, 0)).toHaveText(`Clicks ${clicks + 1}`);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/first` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("First page");
      await expect(mark).toHaveText("Mark");

      for (const mode of WindowModeFixture.modes) {
        await WindowModeFixture.setAsync(window, mode);
        const text = await window.evaluate(() => {
          const probe = document.body.appendChild(document.createElement("span"));
          probe.style.color = "var(--nol-text)";
          const color = getComputedStyle(probe).color;
          probe.remove();
          return color;
        });
        await expect(mark).toHaveCSS("color", text);
      }
      await MediaFixture.emulateAsync(window, { forcedColors: "active" });
      const canvasText = await window.evaluate(() => {
        const probe = document.body.appendChild(document.createElement("span"));
        probe.style.color = "CanvasText";
        const color = getComputedStyle(probe).color;
        probe.remove();
        return color;
      });
      await expect(mark).toHaveCSS("color", canvasText);
      await MediaFixture.emulateAsync(window, { forcedColors: null });

      const covered = await window.evaluate(([left, top, width, height]) => {
        const cover = document.body.appendChild(document.createElement("div"));
        cover.style.cssText = "position:fixed;inset:0;z-index:2147483647";
        const atCenter = document.elementFromPoint(left + width / 2, top + height / 2);
        const atMark = document.elementFromPoint(left + 30, top + 50);
        cover.remove();
        return [atCenter === cover, atMark === cover];
      }, [viewBox.x, viewBox.y, viewBox.width, viewBox.height] as const);
      expect(covered).toEqual([true, true]);
      expect(await readPlacesAsync(window)).toEqual(expect.arrayContaining([[true, expect.anything()]]));

      await tab.focus();
      await window.keyboard.press("ControlOrMeta+KeyW");

      await expect(tab).toHaveCount(0);
      await expect(mark).toHaveCount(0);
      await expect.poll(() => readPlacesAsync(window)).toEqual([]);
      expect(await countWindowsAsync(mainProcess)).toBe(1);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a module's web view keeps its zoom when its page crashes after crossing sites and the module navigates it again, and its zoom keys and find still work", async ({ mainProcess }) => {
    await mainProcess.stopTracingAsync();
    const window = mainProcess.window;
    const mod = process.platform === "darwin" ? "meta" : "control";
    const server = await startServerAsync();
    try {
      const port = portOf(server);
      const origin = `http://${host}:${port}`;
      const otherSite = `http://localhost:${port}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin, otherSite]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/first` })).toEqual({ kind: "Started", origin: null });
      expect(await requestAsync(window, "pages.navigate", { view: 1, url: `${origin}/second` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("First page");
      await expect(view(window, 1)).toHaveText("Second page");

      await pressInFirstViewAsync(mainProcess, "=", [mod]);
      await expect(view(window, 0)).toHaveAttribute("data-zoom", "1.1");
      await pressInFirstViewAsync(mainProcess, "=", [mod]);
      await expect(view(window, 0)).toHaveAttribute("data-zoom", "1.25");
      expect(await readZoomsAsync(mainProcess)).toEqual([1.25, 1]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${otherSite}/second` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Second page");
      expect(await readZoomsAsync(mainProcess)).toEqual([1.25, 1]);
      await expect.poll(() => isFirstViewLoadingAsync(mainProcess)).toBe(false);
      expect(await crashFirstViewAsync(mainProcess)).toBe(true);
      await expect(view(window, 0)).toHaveAttribute("data-event", "Crashed");
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/first` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("First page");
      expect(await readZoomsAsync(mainProcess)).toEqual([1.25, 1]);
      await expect(view(window, 0)).toHaveAttribute("data-zoom", "1.25");
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/second` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Second page");
      await pressInFirstViewAsync(mainProcess, "0", [mod]);
      await expect(view(window, 0)).toHaveAttribute("data-zoom", "1");
      expect(await readZoomsAsync(mainProcess)).toEqual([1, 1]);
      await expect(view(window, 1)).toHaveAttribute("data-zoom", String.empty);
      await pressInFirstViewAsync(mainProcess, "F7");
      await expect(view(window, 0)).toHaveAttribute("data-found", "1 1");
      await pressInFirstViewAsync(mainProcess, "F8");
      await expect(view(window, 0)).toHaveAttribute("data-found", "2 1");
      await expect(window.locator("[data-fixture-content=pages-failure]")).toHaveText(String.empty);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a module's web view refuses its page's own link, location, form and meta refresh and an allowed frame's target=\"_top\" link to an origin it doesn't allow, stays at its page, and reports NavigationRefused for each", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const port = portOf(server);
      const origin = `http://${host}:${port}`;
      const outside = `http://localhost:${port}/second`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      const id = await view(window, 0).getAttribute("data-view");
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/first` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("First page");

      expect(await runInFirstViewAsync(mainProcess, `void Object.assign(document.body.appendChild(document.createElement("a")), { href: ${JSON.stringify(outside)} }).click()`)).toBe(true);
      await expect.poll(async () => (await eventsAsync(window)).filter(t => t === `${id} NavigationRefused`).length).toBe(1);
      expect(await runInFirstViewAsync(mainProcess, `void (location.href = ${JSON.stringify(outside)})`)).toBe(true);
      await expect.poll(async () => (await eventsAsync(window)).filter(t => t === `${id} NavigationRefused`).length).toBe(2);
      expect(await runInFirstViewAsync(mainProcess, `void Object.assign(document.body.appendChild(document.createElement("form")), { action: ${JSON.stringify(outside)}, method: "get" }).submit()`)).toBe(true);
      await expect.poll(async () => (await eventsAsync(window)).filter(t => t === `${id} NavigationRefused`).length).toBe(3);
      expect(await runInFirstViewAsync(mainProcess, `void document.head.appendChild(Object.assign(document.createElement("meta"), { httpEquiv: "refresh", content: ${JSON.stringify(`0;url=${outside}`)} }))`)).toBe(true);
      await expect.poll(async () => (await eventsAsync(window)).filter(t => t === `${id} NavigationRefused`).length).toBe(4);
      expect(await runInFirstViewAsync(mainProcess, `new Promise(resolve => { const frame = document.createElement("iframe"); frame.src = ${JSON.stringify(`${origin}/second`)}; frame.addEventListener("load", resolve); document.body.append(frame); })`)).toBe(true);
      expect(await readFirstViewAsync(mainProcess, "document.querySelector(\"iframe\").contentDocument.title")).toBe("Second page");
      expect(await runInFirstViewAsync(mainProcess, `void Object.assign(document.querySelector("iframe").contentDocument.body.appendChild(document.createElement("a")), { href: ${JSON.stringify(outside)}, target: "_top" }).click()`)).toBe(true);
      await expect.poll(async () => (await eventsAsync(window)).filter(t => t === `${id} NavigationRefused`).length).toBe(5);

      await expect.poll(() => readFirstViewAddressAsync(mainProcess)).toEqual({ address: `${origin}/first`, isLoading: false });
      await expect(view(window, 0)).toHaveText("First page");
      expect(await eventsAsync(window)).not.toContain(`${id} LoadFailed`);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("LinkPressed keeps the pressed address when beforeunload and pagehide call replaceState", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const port = portOf(server);
      const origin = `http://${host}:${port}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      const id = await view(window, 0).getAttribute("data-view");
      const pressed = async (): Promise<string[]> => (await eventsAsync(window)).filter(t => t.startsWith(`${id} LinkPressed`));
      await requestAsync(window, "pages.allow", { publicOrigins: [origin] });
      await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/links` });
      await expect(view(window, 0)).toHaveText("Links");
      expect(await runInFirstViewAsync(mainProcess, 'for (const type of ["beforeunload", "pagehide"]) addEventListener(type, () => { history.replaceState({ scroll: scrollY }, "", location.href); sessionStorage.setItem(type, location.pathname); }, { once: true })')).toBe(true);
      const box = await readViewBoxAsync(window);
      if (Object.isNull(box))
        throw new Error("The page's view has no box.");

      await window.mouse.click(box.x + 20, box.y + 25);
      await expect(view(window, 0)).toHaveText("First page");
      expect(await readFirstViewAsync(mainProcess, 'sessionStorage.getItem("beforeunload")')).toBe("/links");
      expect(await readFirstViewAsync(mainProcess, 'sessionStorage.getItem("pagehide")')).toBe("/links");
      await expect.poll(pressed).toEqual([`${id} LinkPressed ${origin}/first`]);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("LinkPressed skips a fragment and an intercepted link before a document navigation", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const port = portOf(server);
      const origin = `http://${host}:${port}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      const id = await view(window, 0).getAttribute("data-view");
      const pressed = async (): Promise<string[]> => (await eventsAsync(window)).filter(t => t.startsWith(`${id} LinkPressed`));
      await requestAsync(window, "pages.allow", { publicOrigins: [origin] });
      await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/links` });
      await expect(view(window, 0)).toHaveText("Links");
      const box = await readViewBoxAsync(window);
      if (Object.isNull(box))
        throw new Error("The page's view has no box.");
      const followAsync = async (path: string): Promise<void> => {
        expect(await runInFirstViewAsync(mainProcess, `void (document.getElementById("l").href = ${JSON.stringify(path)})`)).toBe(true);
        await window.mouse.click(box.x + 20, box.y + 25);
        await expect.poll(() => readFirstViewAddressAsync(mainProcess)).toEqual({ address: origin + path, isLoading: false });
      };

      await followAsync("/links#section");
      expect(await pressed()).toEqual([]);
      expect(await runInFirstViewAsync(mainProcess, 'navigation.addEventListener("navigate", e => e.intercept(), { once: true })')).toBe(true);
      await followAsync("/handled");
      await expect(view(window, 0)).toHaveText("Links");
      expect(await pressed()).toEqual([]);
      await followAsync("/first");
      await expect.poll(pressed).toEqual([`${id} LinkPressed ${origin}/first`]);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("LinkPressed reports the link before a redirect in both modes, never a scripted or relayed click or a refused link", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const port = portOf(server);
      const origin = `http://${host}:${port}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      const id = await view(window, 0).getAttribute("data-view");
      const origins = [origin, `http://localhost:${port}`];
      const pressed = async (): Promise<string[]> => (await eventsAsync(window)).filter(t => t.startsWith(`${id} LinkPressed`));
      const openLinksAsync = async (): Promise<void> => {
        await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/links` });
        await expect(view(window, 0)).toHaveText("Links");
        expect(await runInFirstViewAsync(mainProcess, 'void (document.getElementById("l").href = "/forward")')).toBe(true);
      };
      await requestAsync(window, "pages.allow", { publicOrigins: origins });
      await openLinksAsync();
      expect(await clickInFirstViewAsync(mainProcess, 75, 25)).toBe(true);
      expect(await runInFirstViewAsync(mainProcess, 'void document.getElementById("l").click()')).toBe(true);
      await expect(view(window, 0)).toHaveText("Second page");
      expect(await pressed()).toEqual([]);

      await openLinksAsync();
      expect(await clickInFirstViewAsync(mainProcess, 20, 25)).toBe(true);
      await expect(view(window, 0)).toHaveText("Second page");
      await expect.poll(pressed).toEqual([`${id} LinkPressed ${origin}/forward`]);

      await requestAsync(window, "pages.allow", origins);
      await openLinksAsync();
      await requestAsync(window, "pages.click", { view: 0, x: 20, y: 25 });
      await expect(view(window, 0)).toHaveText("Second page");
      expect(await pressed()).toEqual([`${id} LinkPressed ${origin}/forward`]);

      await openLinksAsync();
      expect(await clickInFirstViewAsync(mainProcess, 20, 25)).toBe(true);
      await expect(view(window, 0)).toHaveText("Second page");
      await expect.poll(pressed).toEqual([`${id} LinkPressed ${origin}/forward`, `${id} LinkPressed ${origin}/forward`]);

      await openLinksAsync();
      expect(await runInFirstViewAsync(mainProcess, 'void (document.getElementById("l").href = "http://elsewhere.test/")')).toBe(true);
      expect(await clickInFirstViewAsync(mainProcess, 20, 25)).toBe(true);
      await expect.poll(async () => (await eventsAsync(window)).filter(t => t.startsWith(`${id} NavigationRefused`)).length).toBe(1);
      expect(await pressed()).toHaveLength(2);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a module's web view reports the person's own click on a link to an origin it doesn't allow as a refused navigation from a press, and a script's navigation right after the person's click on plain text, or after the link, as not", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const port = portOf(server);
      const origin = `http://${host}:${port}`;
      const outside = `http://localhost:${port}/second`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      const id = await view(window, 0).getAttribute("data-view");
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/first` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("First page");
      expect(await runInFirstViewAsync(mainProcess, `void document.body.prepend(Object.assign(document.createElement("a"), { href: ${JSON.stringify(outside)}, textContent: "Out", style: "display:block;font-size:40px" }))`)).toBe(true);
      expect(await runInFirstViewAsync(mainProcess, "new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")).toBe(true);

      expect(await clickInFirstViewAsync(mainProcess, 20, 70)).toBe(true);
      expect(await runInFirstViewAsync(mainProcess, `void (location.href = ${JSON.stringify(outside)})`)).toBe(true);
      await expect.poll(() => refusalsAsync(window)).toEqual([`${id} ${outside} false`]);
      expect(await clickInFirstViewAsync(mainProcess, 20, 20)).toBe(true);
      await expect.poll(() => refusalsAsync(window)).toEqual([`${id} ${outside} false`, `${id} ${outside} true`]);
      expect(await runInFirstViewAsync(mainProcess, `void (location.href = ${JSON.stringify(outside)})`)).toBe(true);
      await expect.poll(() => refusalsAsync(window)).toEqual([`${id} ${outside} false`, `${id} ${outside} true`, `${id} ${outside} false`]);

      await expect.poll(() => readFirstViewAddressAsync(mainProcess)).toEqual({ address: `${origin}/first`, isLoading: false });
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a module's web view takes no link click the relay sent for the person's, so the page's navigation and new window after the person's next key are not from a press or a link", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const port = portOf(server);
      const origin = `http://${host}:${port}`;
      const outside = `http://localhost:${port}/second`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      const id = await view(window, 0).getAttribute("data-view");
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/first` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("First page");
      expect(await runInFirstViewAsync(mainProcess, `void document.body.prepend(Object.assign(document.createElement("a"), { href: ${JSON.stringify(outside)}, textContent: "Out", elementTiming: "link", style: "display:block;font-size:40px" }))`)).toBe(true);
      expect(await runInFirstViewAsync(mainProcess, linkPaintedScript)).toBe(true);

      await requestAsync(window, "pages.click", { view: 0, x: 20, y: 20 });
      await expect.poll(() => refusalsAsync(window)).toEqual([`${id} ${outside} false`]);
      await window.evaluate(() => document.querySelector<HTMLElement>("webview")?.focus());
      await pressInFirstViewAsync(mainProcess, "K");
      expect(await runInFirstViewAsync(mainProcess, `void (location.href = ${JSON.stringify(outside)})`)).toBe(true);
      await expect.poll(() => refusalsAsync(window)).toEqual([`${id} ${outside} false`, `${id} ${outside} false`]);
      await requestAsync(window, "pages.click", { view: 0, x: 20, y: 20 });
      await expect.poll(() => refusalsAsync(window)).toEqual([`${id} ${outside} false`, `${id} ${outside} false`, `${id} ${outside} false`]);
      await pressInFirstViewAsync(mainProcess, "K");
      expect(await runInFirstViewAsync(mainProcess, `void window.open(${JSON.stringify(outside)})`)).toBe(true);

      await expect.poll(() => windowsAsync(window)).toEqual([`${id} ${outside} false`]);
      await expect.poll(() => readFirstViewAddressAsync(mainProcess)).toEqual({ address: `${origin}/first`, isLoading: false });
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a module's web view's page, told of a relayed key, counts no link click a key brings within 5 seconds of being told, and counts one from a key after that", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const port = portOf(server);
      const origin = `http://${host}:${port}`;
      const outside = `http://localhost:${port}/second`;
      const again = `http://localhost:${port}/third`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      const id = await view(window, 0).getAttribute("data-view");
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/first` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("First page");
      expect(await runInFirstViewAsync(mainProcess, `void document.body.prepend(Object.assign(document.createElement("a"), { id: "out", href: ${JSON.stringify(outside)}, textContent: "Out" }), Object.assign(document.createElement("a"), { id: "again", href: ${JSON.stringify(again)}, textContent: "Again" }))`)).toBe(true);

      expect(await runInFirstViewLinkWorldAsync(mainProcess, "{ const now = performance.now.bind(performance); performance.now = () => now() + 1000000; globalThis.noldovaExpectKeys(); void (performance.now = now); }")).toBe(true);
      await enterOnFirstViewElementAsync(mainProcess, "out");
      await expect.poll(() => refusalsAsync(window)).toEqual([`${id} ${outside} false`]);
      expect(await runInFirstViewLinkWorldAsync(mainProcess, "{ const now = performance.now.bind(performance); performance.now = () => now() - 10000; globalThis.noldovaExpectKeys(); void (performance.now = now); }")).toBe(true);
      await enterOnFirstViewElementAsync(mainProcess, "again");

      await expect.poll(() => refusalsAsync(window)).toEqual([`${id} ${outside} false`, `${id} ${again} true`]);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a module's web view counts the person's own click on a link after a relayed Tab whose release lands in an embedded frame's field", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const port = portOf(server);
      const origin = `http://${host}:${port}`;
      const outside = `http://localhost:${port}/second`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      const id = await view(window, 0).getAttribute("data-view");
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/first` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("First page");
      expect(await runInFirstViewAsync(mainProcess, `void document.body.prepend(Object.assign(document.createElement("a"), { href: ${JSON.stringify(outside)}, textContent: "Out", style: "display:block;font-size:40px" }))`)).toBe(true);
      expect(await runInFirstViewAsync(mainProcess, `new Promise(resolve => { const before = Object.assign(document.createElement("button"), { id: "before", textContent: "Before" }); const frame = Object.assign(document.createElement("iframe"), { srcdoc: "<input id=field>" }); frame.addEventListener("load", resolve); document.body.append(before, frame); })`)).toBe(true);
      expect(await runInFirstViewAsync(mainProcess, paintedScript)).toBe(true);

      await expect.poll(() => focusFirstViewAsync(mainProcess)).toBe(true);
      expect(await runInFirstViewAsync(mainProcess, `void document.getElementById("before").focus()`)).toBe(true);
      await requestAsync(window, "pages.press", { view: 0, key: "Tab", code: "Tab", nativeKeyCode: 0 });
      await expect.poll(() => readFirstViewAsync(mainProcess, `document.querySelector("iframe").contentDocument.activeElement?.id`)).toBe("field");
      expect(await runInFirstViewAsync(mainProcess, "void scrollTo(0, 0)")).toBe(true);
      await expect.poll(() => readFirstViewAsync(mainProcess, "document.elementFromPoint(20, 20)?.closest(`a`)?.href ?? null")).toBe(outside);
      expect(await runInFirstViewLinkWorldAsync(mainProcess, "void 0")).toBe(true);
      expect(await clickInFirstViewAsync(mainProcess, 20, 20)).toBe(true);

      await expect.poll(() => refusalsAsync(window)).toEqual([`${id} ${outside} true`]);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a module's web view forgets the person's link click on their next key, a repeated one too, so a new window to the link after it is not from the link", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      const here = `${origin}/first#here`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      const id = await view(window, 0).getAttribute("data-view");
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/first` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("First page");
      expect(await runInFirstViewAsync(mainProcess, `void document.body.prepend(Object.assign(document.createElement("a"), { href: "#here", textContent: "Here", elementTiming: "link", style: "display:block;font-size:40px" }))`)).toBe(true);
      expect(await runInFirstViewAsync(mainProcess, linkPaintedScript)).toBe(true);

      expect(await clickInFirstViewAsync(mainProcess, 20, 20)).toBe(true);
      await expect.poll(() => readFirstViewAddressAsync(mainProcess)).toEqual({ address: here, isLoading: false });
      await holdClockAsync(mainProcess, true, 6000);
      try {
        await pressInFirstViewAsync(mainProcess, "K", ["isautorepeat"]);
        expect(await runInFirstViewAsync(mainProcess, `void window.open(${JSON.stringify(here)})`)).toBe(true);
        await expect.poll(() => windowsAsync(window)).toEqual([`${id} ${here} false`]);
        await expect(view(window, 1)).toHaveText("First page");
      }
      finally {
        await holdClockAsync(mainProcess, false);
      }
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a module's web view marks a new window as from a link only for the person's own middle or Ctrl or Cmd click on the link, not for a handler's window.open on the same press, even to the link's address", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      const id = await view(window, 0).getAttribute("data-view");
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/links` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Links");
      const line = (path: string, isFromLink: boolean): string => `${id} ${origin}${path} ${String(isFromLink)}`;

      expect(await clickInFirstViewAsync(mainProcess, 20, 25, "middle")).toBe(true);
      await expect.poll(() => windowsAsync(window)).toEqual([line("/first", true)]);
      expect(await commandClickInFirstViewAsync(mainProcess, 20, 25)).toBe(true);
      await expect.poll(() => windowsAsync(window)).toEqual([line("/first", true), line("/first", true)]);
      expect(await clickInFirstViewAsync(mainProcess, 75, 25, "middle")).toBe(true);
      await expect.poll(() => windowsAsync(window)).toEqual([line("/first", true), line("/first", true), line("/a", false)]);
      expect(await clickInFirstViewAsync(mainProcess, 125, 25, "middle")).toBe(true);

      await expect.poll(() => windowsAsync(window)).toEqual([line("/first", true), line("/first", true), line("/a", false), line("/second", false)]);
      await expect(view(window, 1)).toHaveText("Second page");
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a module's web view marks the person's middle click on a link while its page still loads as a new window from the link", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      const id = await view(window, 0).getAttribute("data-view");
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/links-loading` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Links");

      expect(await clickInFirstViewAsync(mainProcess, 20, 25, "middle")).toBe(true);

      await expect.poll(() => windowsAsync(window)).toEqual([`${id} ${origin}/first true`]);
      expect(await isFirstViewLoadingAsync(mainProcess)).toBe(true);
      await expect(view(window, 1)).toHaveText("First page");
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test.describe("in an app with agents", () => {
    test.use({
      mainProcessArguments: async ({}, use) => {
        await BuildVariantFixture.changeProductAsync(t => JSON.stringify({ ...JSON.parse(t), permissionsModule: "notes" }));
        await use([]);
      }
    });

    test("a module's web view refuses a page whose response came from a loopback address its allowed public name may not reach, judged by the address the engine reports for the response, after its server saw the request", async ({ mainProcess }) => {
      const window = mainProcess.window;
      const server = await startServerAsync();
      try {
        const port = portOf(server);
        const origin = `http://${host}:${port}`;
        const rebound = `http://${reboundName}:${port}`;
        await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
        await CommandSearchFixture.searchAsync(window, "Open the page");
        await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
        await window.keyboard.press("Enter");
        await expect(view(window, 1)).toHaveAttribute("data-view", /./);
        const id = await view(window, 0).getAttribute("data-view");
        await requestAsync(window, "pages.allow", [origin, rebound]);
        expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/first` })).toEqual({ kind: "Started", origin: null });
        await expect(view(window, 0)).toHaveText("First page");
        const script = `function FindProxyForURL(url, host) { return host === ${JSON.stringify(reboundName)} ? "PROXY ${host}:${port}" : "DIRECT"; }`;
        expect(await mainProcess.application.evaluate(async ({ webContents }, pacScript) => {
          const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
          if (Object.isUndefined(first))
            return false;
          await first.session.setProxy({ pacScript });
          first.session.resolveProxy = () => Promise.resolve("DIRECT");
          return true;
        }, `data:application/x-ns-proxy-autoconfig;base64,${Buffer.from(script).toString("base64")}`)).toBe(true);

        expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${rebound}/first` })).toEqual({ kind: "Started", origin: null });

        await expect.poll(async () => (await eventsAsync(window)).filter(t => t === `${id} NavigationRefused`).length).toBe(1);
        expect(proxiedRequests).toEqual([`GET ${rebound}/first`]);
        await expect.poll(() => readFirstViewAddressAsync(mainProcess)).toEqual({ address: `${origin}/first`, isLoading: false });
        await expect(view(window, 0)).toHaveText("First page");
      }
      finally {
        await stopServerAsync(server);
      }
    });
  });

  test("a module's web view sends a frame of another allowed origin that navigates to an origin it doesn't allow to its own refused page, which names the view and ends the frame's scripts, reports FrameNavigationRefused, never NavigationRefused, and refuses that page when the page itself asks for it", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const [server, frameServer] = await Promise.all([startServerAsync(), startServerAsync()]);
    try {
      const origin = `http://${host}:${portOf(server)}`;
      const frameOrigin = `http://${host}:${portOf(frameServer)}`;
      const outside = `http://localhost:${portOf(server)}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      const id = await view(window, 0).getAttribute("data-view");
      await requestAsync(window, "pages.allow", [origin, frameOrigin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/first` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("First page");
      expect(await runInFirstViewAsync(mainProcess, "void addEventListener(\"message\", event => (globalThis.seen ??= []).push(String(event.data)))")).toBe(true);
      expect(await runInFirstViewAsync(mainProcess, `new Promise(resolve => { const frame = document.createElement("iframe"); frame.src = ${JSON.stringify(`${frameOrigin}/frame`)}; frame.addEventListener("load", resolve, { once: true }); document.body.append(frame); })`)).toBe(true);
      expect(await readFirstFrameAsync(mainProcess, "globalThis.isLive === true")).toEqual({ address: `${frameOrigin}/frame`, value: true });

      expect(await runInFirstViewAsync(mainProcess, `void (document.querySelector("iframe").src = ${JSON.stringify(`${outside}/parent`)})`)).toBe(true);
      await expect.poll(async () => (await eventsAsync(window)).filter(t => t === `${id} FrameNavigationRefused`).length).toBe(1);
      await expect.poll(async () => (await mainProcess.readFirstViewFrameAddressAsync())?.startsWith("data:text/html;base64,")).toBe(true);
      await expect.poll(async () => (await readFirstFrameAsync(mainProcess, completeTitleScript))?.value).toBe("Pages doesn't open this address");
      const seen = await readFirstViewAsync(mainProcess, "globalThis.seen ?? []");
      const pages = (Array.isArray(seen) ? seen.filter(Object.isString) : []).filter(t => t.startsWith("data:text/html;base64,"));
      expect(pages.length).toBeGreaterThan(0);
      expect(pages.map(t => Buffer.from(t.slice("data:text/html;base64,".length), "base64").toString("utf8")).filter(t => t.includes(`localhost:${portOf(server)}`))).toEqual([]);
      expect(await runInFirstViewAsync(mainProcess, `new Promise(resolve => { const frame = document.querySelector("iframe"); frame.addEventListener("load", resolve, { once: true }); frame.src = ${JSON.stringify(`${frameOrigin}/frame`)}; })`)).toBe(true);
      expect(await readFirstFrameAsync(mainProcess, "globalThis.isLive === true")).toEqual({ address: `${frameOrigin}/frame`, value: true });

      expect(await runInFirstViewAsync(mainProcess, `void document.querySelector("iframe").contentWindow.postMessage(${JSON.stringify(`${outside}/second`)}, "*")`)).toBe(true);
      await expect.poll(async () => (await eventsAsync(window)).filter(t => t === `${id} FrameNavigationRefused`).length).toBe(2);
      await expect.poll(async () => (await mainProcess.readFirstViewFrameAddressAsync())?.startsWith("data:text/html;base64,")).toBe(true);
      await expect.poll(async () => (await readFirstFrameAsync(mainProcess, completeTitleScript))?.value).toBe(`Pages doesn't open ${outside}`);
      const refused = await readFirstFrameAsync(mainProcess, "[document.querySelector(\"h1\").textContent, document.querySelector(\"p\").textContent, typeof globalThis.isLive, document.scripts.length]");
      expect(refused?.address.startsWith("data:text/html;base64,")).toBe(true);
      expect(refused?.value).toEqual([`Pages doesn't open ${outside}`, "Its address isn't one Pages opens.", "undefined", 0]);

      expect(await runInFirstViewAsync(mainProcess, `void (document.querySelector("iframe").src = ${JSON.stringify(refused?.address)})`)).toBe(true);
      await expect.poll(async () => (await eventsAsync(window)).filter(t => t === `${id} FrameNavigationRefused`).length).toBe(3);
      await expect.poll(async () => {
        const address = await mainProcess.readFirstViewFrameAddressAsync();
        return address !== refused?.address && address?.startsWith("data:text/html;base64,");
      }).toBe(true);
      await expect.poll(async () => (await readFirstFrameAsync(mainProcess, completeTitleScript))?.value).toBe("Pages doesn't open this address");
      const again = await readFirstFrameAsync(mainProcess, "typeof globalThis.isLive");
      expect(again?.address.startsWith("data:text/html;base64,")).toBe(true);
      expect(again?.address).not.toBe(refused?.address);

      const events = await eventsAsync(window);
      expect(events).not.toContain(`${id} NavigationRefused`);
      expect(events).not.toContain(`${id} LoadFailed`);
      await expect.poll(() => readFirstViewAddressAsync(mainProcess)).toEqual({ address: `${origin}/first`, isLoading: false });
    }
    finally {
      await Promise.all([stopServerAsync(server), stopServerAsync(frameServer)]);
    }
  });

  for (const targetsTop of [false, true])
    test(`LinkPressed excludes a cross-site frame’s ${targetsTop ? "personal click targeting the top frame" : "relayed click within the frame"}`, async ({ mainProcess }) => {
      const window = mainProcess.window;
      const server = await startServerAsync();
      try {
        const origin = `http://${host}:${portOf(server)}`;
        const frameOrigin = `http://localhost:${portOf(server)}`;
        const page = `${origin}/framed?${encodeURIComponent(`${frameOrigin}/link-frame`)}`;
        await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
        await CommandSearchFixture.searchAsync(window, "Open the page");
        await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
        await window.keyboard.press("Enter");
        await expect(view(window, 1)).toHaveAttribute("data-view", /./);
        await requestAsync(window, "pages.allow", { publicOrigins: [origin, frameOrigin] });
        expect(await requestAsync(window, "pages.navigate", { view: 0, url: page })).toEqual({ kind: "Started", origin: null });
        await expect.poll(() => mainProcess.readFrameInViewAtAsync(page, "document.body.innerText")).toEqual({ address: `${frameOrigin}/link-frame`, value: "Out" });
        await expect(view(window, 0)).toHaveText("Framed");
        const box = await readViewBoxAsync(window);
        if (Object.isNull(box))
          throw new Error("The page's view has no box.");
        let moves = 0;
        await expect(async () => {
          moves += 1;
          if (targetsTop)
            await window.mouse.move(box.x + 30 + moves % 2, box.y + 70);
          else
            await requestAsync(window, "pages.move", { view: 0, x: 30 + moves % 2, y: 70 });
          expect((await mainProcess.readFrameInViewAtAsync(page, "globalThis.isPointed === true"))?.value).toBe(true);
        }).toPass({ timeout: 20000 });

        if (targetsTop) {
          expect((await readFirstFrameAsync(mainProcess, 'document.querySelector("a").target = "_top"'))?.value).toBe("_top");
          await window.mouse.click(box.x + 30, box.y + 70);
          await expect.poll(() => readFirstViewAddressAsync(mainProcess)).toEqual({ address: `${frameOrigin}/first`, isLoading: false });
        }
        else {
          await requestAsync(window, "pages.click", { view: 0, x: 30, y: 70 });
          await expect.poll(() => mainProcess.readFrameAddressInViewAtAsync(page)).toBe(`${frameOrigin}/first`);
        }
        const links = async (): Promise<string[]> => (await eventsAsync(window)).filter(t => t.includes(" LinkPressed "));
        expect(await links()).toEqual([]);
        if (targetsTop) {
          const id = await view(window, 0).getAttribute("data-view");
          await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/links` });
          await expect(view(window, 0)).toHaveText("Links");
          await window.mouse.click(box.x + 20, box.y + 25);
          await expect(view(window, 0)).toHaveText("First page");
          await expect.poll(links).toEqual([`${id} LinkPressed ${origin}/first`]);
        }
      }
      finally {
        await stopServerAsync(server);
      }
    });

  test("a person's middle click in a frame of another site counts as their recent input for both new windows its handler asks for, and as their press for the first", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      const frameOrigin = `http://localhost:${portOf(server)}`;
      const page = `${origin}/framed?${encodeURIComponent(`${frameOrigin}/press-frame`)}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin, frameOrigin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: page })).toEqual({ kind: "Started", origin: null });
      await expect.poll(() => mainProcess.readFrameInViewAtAsync(page, "document.title")).toEqual({ address: `${frameOrigin}/press-frame`, value: "Pressed" });
      await expect(view(window, 0)).toHaveText("Framed");
      const box = await readViewBoxAsync(window);
      if (Object.isNull(box))
        throw new Error("The page's view has no box.");
      const left = box.x + 60;
      const top = box.y + 60;
      let moves = 0;
      await expect(async () => {
        moves += 1;
        await window.mouse.move(left + moves % 2, top);
        expect((await mainProcess.readFrameInViewAtAsync(page, "globalThis.isPointed === true"))?.value).toBe(true);
      }).toPass({ timeout: 20000 });

      await window.mouse.click(left, top, { button: "middle" });

      await expect(view(window, 0)).toHaveAttribute("data-requests", `${frameOrigin}/a true ${frameOrigin} foreground-tab true\n${frameOrigin}/b true ${frameOrigin} foreground-tab false\n`);
      await expect(view(window, 1)).toHaveText("Page b");
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a person's key in a frame of another site counts as their recent input and press for the new window its handler asks for, and a key the runtime part relays doesn't count for one the frame asks for after it", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      const frameOrigin = `http://localhost:${portOf(server)}`;
      const page = `${origin}/framed?${encodeURIComponent(`${frameOrigin}/key-frame`)}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin, frameOrigin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: page })).toEqual({ kind: "Started", origin: null });
      await expect.poll(() => mainProcess.readFrameInViewAtAsync(page, "document.title")).toEqual({ address: `${frameOrigin}/key-frame`, value: "Keyed" });
      await expect(view(window, 0)).toHaveText("Framed");
      const box = await readViewBoxAsync(window);
      if (Object.isNull(box))
        throw new Error("The page's view has no box.");
      const left = box.x + 60;
      const top = box.y + 60;
      let moves = 0;
      await expect(async () => {
        moves += 1;
        await window.mouse.move(left + moves % 2, top);
        expect((await mainProcess.readFrameInViewAtAsync(page, "globalThis.isPointed === true"))?.value).toBe(true);
      }).toPass({ timeout: 20000 });
      await window.mouse.click(left, top);
      await expect.poll(async () => (await mainProcess.readFrameInViewAtAsync(page, "document.activeElement?.id"))?.value).toBe("f");
      const relayed = `${frameOrigin}/k false ${frameOrigin} foreground-tab false\n${frameOrigin}/r false ${frameOrigin} foreground-tab false\n`;

      await holdClockAsync(mainProcess, true, 6000);
      try {
        await requestAsync(window, "pages.press", { view: 0, key: "k", code: "KeyK", nativeKeyCode: 0 });
        await mainProcess.readFrameInViewAtAsync(page, "void window.open(\"/r\")");
        await expect(view(window, 0)).toHaveAttribute("data-requests", relayed);
      }
      finally {
        await holdClockAsync(mainProcess, false);
      }
      await holdClockAsync(mainProcess, true, 12000);
      try {
        const pressed = await mainProcess.application.evaluate(async ({ webContents }) => {
          const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
          if (first === undefined)
            return false;
          if (!first.debugger.isAttached())
            first.debugger.attach();
          await first.debugger.sendCommand("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "k", code: "KeyK", windowsVirtualKeyCode: 75, nativeVirtualKeyCode: 75 });
          await first.debugger.sendCommand("Input.dispatchKeyEvent", { type: "keyUp", key: "k", code: "KeyK", windowsVirtualKeyCode: 75, nativeVirtualKeyCode: 75 });
          return true;
        });
        expect(pressed).toBe(true);

        await expect(view(window, 0)).toHaveAttribute("data-requests", `${relayed}${frameOrigin}/k true ${frameOrigin} foreground-tab true\n`);
        await expect(view(window, 1)).toHaveText("Page k");
      }
      finally {
        await holdClockAsync(mainProcess, false);
      }
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a module's web view loads a frame's about:srcdoc, and its page's own top-level about:srcdoc, which the engine refuses itself with its error page, is reported as NavigationRefused without a LoadFailed", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      const id = await view(window, 0).getAttribute("data-view");
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/first` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("First page");

      expect(await runInFirstViewAsync(mainProcess, "new Promise(resolve => { const frame = document.createElement(\"iframe\"); frame.srcdoc = \"<p>Inline</p>\"; frame.addEventListener(\"load\", resolve); document.body.append(frame); })")).toBe(true);
      expect(await readFirstViewAsync(mainProcess, "document.querySelector(\"iframe\").contentDocument.body.textContent")).toBe("Inline");
      expect(await eventsAsync(window)).not.toContain(`${id} NavigationRefused`);

      for (const address of ["about:srcdoc", "about:srcdoc#x"]) {
        expect(await runInFirstViewAsync(mainProcess, `void (location.href = ${JSON.stringify(address)})`)).toBe(true);
        await expect.poll(() => readFirstViewAddressAsync(mainProcess)).toEqual({ address, isLoading: false });
        expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/first` })).toEqual({ kind: "Started", origin: null });
        await expect.poll(() => readFirstViewAddressAsync(mainProcess)).toEqual({ address: `${origin}/first`, isLoading: false });
        await expect(view(window, 0)).toHaveText("First page");
      }

      const events = await eventsAsync(window);
      expect(events.filter(t => t === `${id} NavigationRefused`)).toHaveLength(2);
      expect(events).not.toContain(`${id} LoadFailed`);
      await expect(window.locator("[data-fixture-content=pages-failure]")).toHaveText(String.empty);
      await expect.poll(() => mainProcess.failures.filter(t => t.includes("Failed to load URL: about:srcdoc")).length).toBeGreaterThanOrEqual(2);
      expect(mainProcess.acceptFailures(/Failed to load URL: about:srcdoc(#x)? with error: ERR_INVALID_URL|--trace-warnings/).length).toBeGreaterThan(0);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a module's web view that crashes while its page still loads reports Crashed last, with no State from that load after it", async ({ mainProcess }) => {
    await mainProcess.stopTracingAsync();
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/loading` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Loading page");
      expect(await isFirstViewLoadingAsync(mainProcess)).toBe(true);

      expect(await crashFirstViewAsync(mainProcess)).toBe(true);
      await expect(view(window, 0)).toHaveAttribute("data-event", "Crashed");
      await expect.poll(() => isFirstViewLoadingAsync(mainProcess)).toBe(false);
      expect(await requestAsync(window, "pages.navigate", { view: 1, url: `${origin}/second` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 1)).toHaveText("Second page");

      expect(await view(window, 0).getAttribute("data-event")).toBe("Crashed");
      await expect(window.locator("[data-fixture-content=pages-failure]")).toHaveText(String.empty);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a module's web view shows the window's own color until its first page is there, then paints white behind a page that sets no background and the engine's dark color behind a page of the dark scheme", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    heldResponses.length = 0;
    try {
      const origin = `http://${host}:${portOf(server)}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await window.locator("[data-fixture-content=pages-content]").evaluate(t => t.style.backgroundColor = "rgb(200, 0, 0)");
      await requestAsync(window, "pages.allow", [origin]);

      const id = await view(window, 0).getAttribute("data-view");
      await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/dropped` });
      await expect.poll(() => eventsAsync(window)).toContain(`${id} LoadFailed`);
      expect(await WebViewLookFixture.colorAsync(mainProcess), "the color after a first page that failed to load").toEqual([200, 0, 0]);

      await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/held` });
      await expect.poll(() => heldResponses.length).toBe(1);
      expect(await WebViewLookFixture.colorAsync(mainProcess), "the color before the first page's answer").toEqual([200, 0, 0]);

      await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/plain` });
      await expect(view(window, 0)).toHaveText("plain");
      await expect.poll(() => WebViewLookFixture.colorAsync(mainProcess), { message: "the color behind a page that sets none" }).toEqual([255, 255, 255]);

      await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/dark-scheme` });
      await expect(view(window, 0)).toHaveText("dark-scheme");
      await expect.poll(() => WebViewLookFixture.colorAsync(mainProcess), { message: "the color behind a page of the dark scheme" }).toEqual([18, 18, 18]);
      await expect.poll(() => mainProcess.failures.filter(t => t.includes(`Failed to load URL: ${origin}/dropped`)).length).toBeGreaterThan(0);
      mainProcess.acceptFailures(/Failed to load URL: \S+\/dropped |--trace-warnings/);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a module's web view answers the runtime part's relayed calls while its page still loads, the first call and the next", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/loading` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Loading page");

      expect(await requestAsync(window, "pages.runtime", { view: 0, isEnabled: true }), "The first relayed call wasn't answered while the page loads.")
        .toBeNull();
      expect(await requestAsync(window, "pages.runtime", { view: 0, isEnabled: false }), "The next relayed call wasn't answered while the page loads.")
        .toBeNull();
      expect(await isFirstViewLoadingAsync(mainProcess)).toBe(true);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a module that takes new-window requests gets a script's, a popup's, a link's and a middle-clicked link's with each disposition, the links saying the person's input came just before, opens each in a view of its own, and the host refuses a burst over five a second", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/opener` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Opener");
      const id = await view(window, 0).getAttribute("data-view");

      const script = `${origin}/second false ${origin} foreground-tab false\n`;
      const popup = `${origin}/second false ${origin} new-window false\n`;
      const link = `${origin}/first true ${origin} foreground-tab true\n`;
      expect(await runInFirstViewAsync(mainProcess, "window.open('/second')")).toBe(true);
      await expect(view(window, 0)).toHaveAttribute("data-requests", script);
      await expect(view(window, 1)).toHaveText("Second page");
      expect(await runInFirstViewAsync(mainProcess, "window.open('/second', '_blank', 'popup')")).toBe(true);
      await expect(view(window, 0)).toHaveAttribute("data-requests", `${script}${popup}`);
      await holdClockAsync(mainProcess, true);
      try {
        expect(await clickInFirstViewAsync(mainProcess, 20, 20)).toBe(true);
        await expect(view(window, 0)).toHaveAttribute("data-requests", `${script}${popup}${link}`);
        await expect(view(window, 1)).toHaveText("First page");
        await expect.poll(() => readViewAddressAsync(mainProcess, 1)).toEqual({ address: `${origin}/first`, isLoading: false });
        const clicked = waitForNextPageAsync(mainProcess, 1);
        expect(await clickInFirstViewAsync(mainProcess, 20, 20, "middle")).toBe(true);
        await expect(view(window, 0)).toHaveAttribute("data-requests", `${script}${popup}${link}${origin}/first true ${origin} background-tab true\n`);
        expect(await clicked).toBe(`${origin}/first`);
      }
      finally {
        await holdClockAsync(mainProcess, false);
      }
      expect(await readPlacesAsync(window)).toHaveLength(2);

      await holdClockAsync(mainProcess, true, 4000);
      const burst = await runInFirstViewAsync(mainProcess, "for (let index = 0; index < 7; index++) window.open('/first?' + index)").finally(() => holdClockAsync(mainProcess, false));
      expect(burst).toBe(true);
      const requestedAsync = async (): Promise<number> => ((await view(window, 0).getAttribute("data-requests")) ?? String.empty).split("\n").filter(t => t.length > 0).length - 4;
      const refusedAsync = async (): Promise<number> => (await eventsAsync(window)).filter(t => t === `${id} RequestRefused`).length;
      await expect.poll(async () => await requestedAsync() + await refusedAsync()).toBe(7);
      expect(await requestedAsync()).toBe(5);
      expect(await refusedAsync()).toBe(2);
      expect(await readPlacesAsync(window)).toHaveLength(2);
      const last = (await view(window, 0).getAttribute("data-requests"))?.trimEnd().split("\n").at(-1)?.split(" ")[0];
      await expect.poll(() => readViewAddressAsync(mainProcess, 1)).toEqual({ address: last, isLoading: false });
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a page's popup window.open on the person's press opens a pop-up over the window, titled with its page's origin, whose page reaches nothing of the app, answers its opener and closes, and the module never hears of it", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/sign-in-opener` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Sign-in opener");
      const windows = await countWindowsAsync(mainProcess);

      expect(await clickInFirstViewAsync(mainProcess, 50, 20)).toBe(true);
      await expect.poll(() => readFirstViewAsync(mainProcess, "globalThis.answer === undefined ? null : [globalThis.answer.require, globalThis.answer.process, globalThis.answer.bridge].join(\" \")")).toBe("undefined undefined undefined");
      const extra = await readFirstViewAsync(mainProcess, "globalThis.answer.names.filter(t => !Object.getOwnPropertyNames(window).includes(t))");
      const popUp = await mainProcess.application.evaluate(({ BrowserWindow }) => {
        const found = BrowserWindow.getAllWindows().find(t => t.getParentWindow() !== null && t.webContents.getURL().endsWith("/sign-in"));
        return found === undefined ? null : { title: found.getTitle(), isVisible: found.isVisible(), hasParent: found.getParentWindow() !== null };
      });
      const opened = await countWindowsAsync(mainProcess);
      expect(await runInFirstViewAsync(mainProcess, "globalThis.popUp.postMessage(\"done\", \"*\")")).toBe(true);
      await expect.poll(() => readFirstViewAsync(mainProcess, "globalThis.popUp.closed")).toBe(true);
      await expect.poll(() => countWindowsAsync(mainProcess)).toBe(windows);

      expect(extra).toEqual([]);
      expect(popUp).toEqual({ title: origin, isVisible: true, hasParent: true });
      expect(opened).toBe(windows + 1);
      expect(await view(window, 0).getAttribute("data-requests") ?? String.empty).not.toContain("sign-in");
      expect((await eventsAsync(window)).filter(t => t.endsWith("NewWindowRequested") || t.endsWith("RequestRefused"))).toEqual([]);
      expect(mainProcess.acceptFailures(/^main: \S+ Web view \d+ opened a pop-up for a page's popup request on the person's press$/)).toHaveLength(1);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("the module's filter and the profile's privacy work in a pop-up as in its view, from its first page's first script, and the pop-up still answers its opener, while the module's view shows nothing of it", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);
      await requestAsync(window, "pages.filter", { blocked: ["/ads/"], cut: ["fbclid"], styles: "#ad { display: none !important; }", script: "globalThis.fixed = 1;", isFiltered: true });
      await requestAsync(window, "pages.privacy", { globalPrivacyControl: true, script: "globalThis.guarded = (globalThis.guarded ?? 0) + 1;" });
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/filtered-sign-in-opener` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Sign-in opener");
      filterRequests.length = 0;

      expect(await clickInFirstViewAsync(mainProcess, 50, 20)).toBe(true);
      await expect.poll(() => readFirstViewAsync(mainProcess, "globalThis.answer === undefined ? null : globalThis.answer")).toEqual(["1", "true", "/wanted.js", "none", "block", "1", "1", "true"]);
      const judged = await requestAsync(window, "pages.filtered", null);
      const shown = [await view(window, 0).getAttribute("data-address"), await view(window, 0).textContent()];
      const events = await eventsAsync(window);
      expect(await runInFirstViewAsync(mainProcess, "globalThis.popUp.postMessage(\"done\", \"*\")")).toBe(true);
      await expect.poll(() => readFirstViewAsync(mainProcess, "globalThis.popUp.closed")).toBe(true);

      expect(filterRequests).toEqual(["/wanted.js"]);
      expect(judged).toEqual(expect.arrayContaining([`Script ${origin}/ads/unwanted.js ${origin} ${origin} pop-up`, `Script ${origin}/wanted.js ${origin} ${origin} pop-up`, `SubFrame ${origin}/filtered-frame ${origin} ${origin} pop-up`]));
      expect(judged).toHaveLength(3);
      expect(shown).toEqual([`${origin}/filtered-sign-in-opener`, "Sign-in opener"]);
      expect(events.filter(t => t.endsWith("NewWindowRequested") || t.endsWith("RequestRefused"))).toEqual([]);
      expect(mainProcess.acceptFailures(/^main: \S+ Web view \d+ opened a pop-up for a page's popup request on the person's press$/)).toHaveLength(1);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a pop-up's first page has the privacy script and the filter's from its first script, once each, when its opener is busy and when its address leads over another site back to its opener's, and the privacy script alone when a frame of another site opened it", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const port = portOf(server);
      const origin = `http://${host}:${port}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin, `http://localhost:${port}`]);
      await requestAsync(window, "pages.filter", { blocked: ["/ads/"], cut: ["fbclid"], styles: "#ad { display: none !important; }", script: "globalThis.fixed = 1;", isFiltered: true });
      await requestAsync(window, "pages.privacy", { globalPrivacyControl: true, script: "globalThis.guarded = (globalThis.guarded ?? 0) + 1;" });
      const answers: unknown[] = [];

      for (const asked of [{ url: "/filtered-sign-in?id=1", isBusy: true }, { url: "/away-and-back" }, { url: "/filtered-sign-in?id=1", isFramed: true }]) {
        const page = `${origin}${popUpOpenerPath(asked)}`;
        expect(await requestAsync(window, "pages.navigate", { view: 0, url: page })).toEqual({ kind: "Started", origin: null });
        await expect(view(window, 0)).toHaveAttribute("data-address", page);
        await expect(view(window, 0)).toHaveText("Sign-in opener");
        if (asked.isFramed === true) {
          const box = await readViewBoxAsync(window);
          if (Object.isNull(box))
            throw new Error("The page's view has no box.");
          let moves = 0;
          await expect(async () => {
            moves += 1;
            await window.mouse.move(box.x + 60 + moves % 2, box.y + 40);
            expect((await mainProcess.readFrameInViewAtAsync(page, "globalThis.isPointed === true"))?.value).toBe(true);
          }).toPass({ timeout: 20000 });
          await window.mouse.click(box.x + 60, box.y + 40);
        }
        else
          expect(await clickInFirstViewAsync(mainProcess, 50, 20)).toBe(true);
        await expect.poll(() => readFirstViewAsync(mainProcess, "globalThis.answer?.[3] ?? null")).toBe("none");
        answers.push(await readFirstViewAsync(mainProcess, "globalThis.answer"));
        await closePopUpsAsync(mainProcess);
        await expect.poll(() => countPopUpsAsync(mainProcess)).toBe(0);
      }

      expect(answers).toEqual(["1", "1", "undefined"].map(t => [t, "true", "/wanted.js", "none", "block", "1", "1", "true"]));
      expect(mainProcess.acceptFailures(/^main: \S+ Web view \d+ opened a pop-up for a page's popup request on the person's press$/)).toHaveLength(3);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a pop-up's address reaches no event of its view, whether the pop-up writes to its opener's console, fails in it or answers the wrong site", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const port = portOf(server);
      const origin = `http://${host}:${port}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin, `http://localhost:${port}`]);
      await requestAsync(window, "pages.watchReports", 0);

      for (const site of [origin, `http://localhost:${port}`]) {
        const asked = { url: "/leaking?code=secret", isFramed: false };
        const address = `${origin}${popUpOpenerPath(asked)}`;
        expect(await requestAsync(window, "pages.navigate", { view: 0, url: address })).toEqual({ kind: "Started", origin: null });
        await expect(view(window, 0)).toHaveAttribute("data-address", address);
        await expect(view(window, 0)).toHaveText("Sign-in opener");
        expect(await runInFirstViewAsync(mainProcess, `void (globalThis.answer = undefined, document.getElementById("d").addEventListener("click", event => { event.stopImmediatePropagation(); globalThis.popUp = window.open(${JSON.stringify(`${site}/leaking`)} + "?code=" + "secret", "sign-in", "popup"); }, true))`)).toBe(true);
        expect(await clickInFirstViewAsync(mainProcess, 50, 20)).toBe(true);
        await expect.poll(() => readFirstViewAsync(mainProcess, "globalThis.answer")).toBe("told");
        expect(await runInFirstViewAsync(mainProcess, `console.log("After ${site}")`)).toBe(true);
        await expect.poll(async () => (await reportsAsync(window)).some(t => t.includes(`After ${site}`))).toBe(true);
        await closePopUpsAsync(mainProcess);
        await expect.poll(() => countPopUpsAsync(mainProcess)).toBe(0);
        expect(await runInFirstViewAsync(mainProcess, `console.log("Closed ${site}")`)).toBe(true);
        await expect.poll(async () => (await reportsAsync(window)).some(t => t.includes(`Closed ${site}`))).toBe(true);
      }
      const reports = await reportsAsync(window);

      expect(reports.filter(t => t.startsWith("Page.windowOpen ")).map(t => t.includes("/leaking"))).toEqual([false, false]);
      expect(reports.filter(t => t.includes("/leaking?code=secret") || t.includes("Signed in at"))).toEqual([]);
      expect(mainProcess.acceptFailures(/^main: \S+ Web view \d+ opened a pop-up for a page's popup request on the person's press$/)).toHaveLength(2);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a pop-up that moves on to a site its view doesn't allow, by a link, a script or a redirect, closes, the module's window alone is told the site, and the next press opens another", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const port = portOf(server);
      const origin = `http://${host}:${port}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);
      const refusals: string[] = [];

      for (const how of ["link", "script", "redirect"]) {
        const address = `${origin}${popUpOpenerPath({ url: `/moves-on/${how}` })}`;
        expect(await requestAsync(window, "pages.navigate", { view: 0, url: address })).toEqual({ kind: "Started", origin: null });
        await expect(view(window, 0)).toHaveAttribute("data-address", address);
        await expect(view(window, 0)).toHaveText("Sign-in opener");
        expect(await clickInFirstViewAsync(mainProcess, 50, 20)).toBe(true);
        refusals.push(`PopUpRefused http://localhost:${port}\n`);

        await expect(view(window, 0), `The window wasn't told of the ${how}.`).toHaveAttribute("data-requests", refusals.join(String.empty));
        await expect.poll(() => countPopUpsAsync(mainProcess), { message: `The pop-up stayed after the ${how}.` }).toBe(0);
        await expect.poll(() => readFirstViewAsync(mainProcess, "globalThis.popUp.closed")).toBe(true);
      }
      const holding = `${origin}${popUpOpenerPath({ url: "/holding" })}`;
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: holding })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveAttribute("data-address", holding);
      await expect(view(window, 0)).toHaveText("Sign-in opener");
      expect(await clickInFirstViewAsync(mainProcess, 50, 20)).toBe(true);
      await expect.poll(() => readFirstViewAsync(mainProcess, "globalThis.answer ?? null")).toBe("shown");

      expect(await countPopUpsAsync(mainProcess)).toBe(1);
      await closePopUpsAsync(mainProcess);
      await expect.poll(() => countPopUpsAsync(mainProcess)).toBe(0);
      expect((await eventsAsync(window)).filter(t => t.includes("PopUpRefused") || t.includes("localhost"))).toEqual([]);
      expect(mainProcess.acceptFailures(/^main: \S+ Web view \d+ opened a pop-up for a page's popup request on the person's press$/)).toHaveLength(4);
      expect(mainProcess.acceptFailures(/^main: \S+ Web view \d+'s pop-up refused a page its view's allowed sites leave out$/)).toHaveLength(3);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a page decides neither its pop-up's frame nor whether the person can leave it, a pop-up can't refuse to close for the person or with its view, and the module is told each pop-up's page the person used once, as the pop-up's", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);
      const features = "popup,width=480,height=600,frame=no,closable=no,modal=yes,alwaysOnTop=yes,kiosk=yes,fullscreen=yes,focusable=no,movable=no,show=no,opacity=0,transparent=yes,skipTaskbar=yes";
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}${popUpOpenerPath({ url: "/holding", features })}` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Sign-in opener");

      expect(await clickInFirstViewAsync(mainProcess, 50, 20)).toBe(true);
      await expect.poll(() => readFirstViewAsync(mainProcess, "globalThis.answer ?? null")).toBe("shown");
      const shown = await mainProcess.application.evaluate(({ BrowserWindow }) => {
        const found = BrowserWindow.getAllWindows().find(t => t.webContents.getURL().endsWith("/holding"));
        if (found === undefined)
          return null;
        return { isVisible: found.isVisible(), isClosable: found.isClosable(), isModal: found.isModal(), isOnTop: found.isAlwaysOnTop(), isKiosk: found.isKiosk(), isFull: found.isFullScreen(),
          isFocusable: found.isFocusable(), isMovable: found.isMovable(), opacity: found.getOpacity(), isParentEnabled: found.getParentWindow()?.isEnabled(),
          hasFrame: process.platform === "linux" || found.getBounds().height > found.getContentBounds().height };
      });
      expect(await requestAsync(window, "pages.uses", null)).toEqual([origin]);
      await pressInHoldingPopUpAsync(mainProcess);
      await pressInHoldingPopUpAsync(mainProcess);
      await expect.poll(() => requestAsync(window, "pages.uses", null)).toEqual([origin, `${origin} pop-up`]);
      await closePopUpsAsync(mainProcess);

      await expect.poll(() => readFirstViewAsync(mainProcess, "globalThis.popUp.closed")).toBe(true);
      await expect.poll(() => countPopUpsAsync(mainProcess)).toBe(0);
      expect(await runInFirstViewAsync(mainProcess, "void (globalThis.answer = undefined)")).toBe(true);
      expect(await clickInFirstViewAsync(mainProcess, 50, 20)).toBe(true);
      await expect.poll(() => readFirstViewAsync(mainProcess, "globalThis.answer ?? null")).toBe("shown");
      await pressInHoldingPopUpAsync(mainProcess);
      await expect.poll(() => requestAsync(window, "pages.uses", null)).toEqual([origin, `${origin} pop-up`, `${origin} pop-up`]);
      const tab = window.locator("nol-tab[data-tab-key=\"document/pages.page/1\"]");
      await tab.focus();
      await window.keyboard.press("ControlOrMeta+KeyW");
      await expect(tab).toHaveCount(0);
      await expect.poll(() => countPopUpsAsync(mainProcess)).toBe(0);
      expect(shown).toEqual({ isVisible: true, isClosable: true, isModal: false, isOnTop: false, isKiosk: false, isFull: false, isFocusable: true, isMovable: true, opacity: 1, isParentEnabled: true, hasFrame: true });
      expect(mainProcess.acceptFailures(/^main: \S+ Web view \d+ opened a pop-up for a page's popup request on the person's press$/)).toHaveLength(2);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a press of the person's in a view gives its page one new window, so a handler's second request, a relayed click's and a script's get none, and a touch gives one as a click does, but Escape or Shift alone gives none", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/presses` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Presses");
      const line = (path: string, disposition: string, isFromPress: boolean): string => `${origin}${path} true ${origin} ${disposition} ${String(isFromPress)}\n`;

      const middle = `${line("/a", "foreground-tab", true)}${line("/b", "foreground-tab", false)}`;
      await holdClockAsync(mainProcess, true);
      try {
        expect(await clickInFirstViewAsync(mainProcess, 50, 20, "middle")).toBe(true);
        await expect(view(window, 0)).toHaveAttribute("data-requests", middle);
        await requestAsync(window, "pages.click", { view: 0, x: 50, y: 20 });
        const relayed = `${middle}${line("/r", "foreground-tab", false)}`;
        await expect(view(window, 0)).toHaveAttribute("data-requests", relayed);
        const touched = await mainProcess.application.evaluate(async ({ webContents }) => {
          const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
          if (first === undefined)
            return false;
          await first.debugger.sendCommand("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 50, y: 20 }] });
          await first.debugger.sendCommand("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
          return true;
        });
        expect(touched).toBe(true);
        await expect.poll(async () => ((await view(window, 0).getAttribute("data-requests")) ?? String.empty).slice(relayed.length)).toMatch(new RegExp(`^${origin}/t true ${origin} [a-z-]+ true\n$`));
        expect(await runInFirstViewAsync(mainProcess, "window.open('/s')")).toBe(true);
        await expect.poll(async () => (await view(window, 0).getAttribute("data-requests"))?.split("\n").find(t => t.startsWith(`${origin}/s `))).toBe(`${origin}/s true ${origin} foreground-tab false`);
      }
      finally {
        await holdClockAsync(mainProcess, false);
      }

      const keyed = async (): Promise<string[]> => ((await view(window, 0).getAttribute("data-requests")) ?? String.empty).split("\n").filter(t => t.startsWith(`${origin}/k/`));
      await holdClockAsync(mainProcess, true, 4000);
      try {
        await pressInFirstViewAsync(mainProcess, "Escape");
        await expect.poll(keyed).toEqual([`${origin}/k/Escape true ${origin} foreground-tab false`]);
        await pressInFirstViewAsync(mainProcess, "Shift");
        await expect.poll(keyed).toEqual([`${origin}/k/Escape true ${origin} foreground-tab false`, `${origin}/k/Shift true ${origin} foreground-tab false`]);
        await pressInFirstViewAsync(mainProcess, "K");
        await expect.poll(async () => (await keyed()).slice(2).join("\n")).toMatch(new RegExp(`^${origin}/k/[kK] true ${origin} foreground-tab true$`));
        await expect(view(window, 1)).toHaveText("Page k");
      }
      finally {
        await holdClockAsync(mainProcess, false);
      }
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a view whose window loads its page again while the view's own page starts loading closes without a failed load", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);
      const views = await listAsync(window);
      const before = views.map(t => t.readString("id"));
      expect(before).toHaveLength(2);
      for (const place of new Set(views.map(t => JSON.stringify({ document: t.readString("pane"), instance: t.readString("instance") }))))
        await expect.poll(async () => JSON.stringify(await PageBridgeFixture.evaluateAsync(window, t => t.readLayout()))).toContain(place);

      const closed = await mainProcess.application.evaluate(({ BrowserWindow, webContents }, url) => {
        const shell = BrowserWindow.getAllWindows()[0];
        const pages = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
        const [page] = pages;
        if (shell === undefined || page === undefined)
          return [];
        const ids = pages.map(t => t.id);
        void page.loadURL(url).catch(() => undefined);
        shell.webContents.reload();
        return ids;
      }, `${origin}/second`);

      expect(closed).toHaveLength(2);
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await expect.poll(async () => (await readViewIdsAsync(mainProcess)).map(t => closed.includes(t))).toEqual([false, false]);
      await expect.poll(async () => (await listAsync(window)).map(t => before.includes(t.readString("id")))).toEqual([false, false]);
      await expect.poll(() => requestAsync(window, "pages.events", null)).toEqual(expect.arrayContaining(before.map(id => `${id} Closed`)));
      expect((await eventsAsync(window)).filter(t => before.some(id => t === `${id} LoadFailed`))).toEqual([]);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a page refused full screen while it is busy and its view changes size still sees itself enter and leave, and fills the display on the person's next click", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      await openFullScreenPageAsync(window, `http://${host}:${portOf(server)}`);
      const before = await readWindowFillAsync(mainProcess);

      await resizeWhileItEntersBusyAsync(mainProcess, false);
      await expect(view(window, 0)).toHaveText("Windowed 2");
      await holdFullScreenDeadlineAsync(mainProcess, false);
      expect(await readWindowFillAsync(mainProcess)).toEqual(before);

      await fillFromFirstViewAsync(mainProcess);
      await expect(view(window, 0)).toHaveText("Full 3");
      await pressInFirstViewAsync(mainProcess, "Escape");
      await expect(view(window, 0)).toHaveText("Windowed 4");
      await expect.poll(() => readWindowFillAsync(mainProcess), { timeout: 10_000 }).toEqual(before);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  for (const [path, place] of [["/full-embedded", ""], ["/full-closed", " in a closed shadow root"]] as const)
    test(`a busy frame of another site${place} that is refused full screen while its view changes size sees itself enter and leave, and fills the display on the person's next click`, async ({ mainProcess }) => {
      const window = mainProcess.window;
      const server = await startServerAsync();
      try {
        const origin = `http://${host}:${portOf(server)}`;
        await openFullScreenPageAsync(window, origin);
        await requestAsync(window, "pages.allow", [origin, `http://localhost:${portOf(server)}`]);
        expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}${path}` })).toEqual({ kind: "Started", origin: null });
        const titleAsync = async (): Promise<unknown> => (await readFirstFrameAsync(mainProcess, "document.title"))?.value;
        await expect.poll(titleAsync).toBe("Windowed 0");
        const before = await readWindowFillAsync(mainProcess);

        await resizeWhileItEntersBusyAsync(mainProcess, true);
        await expect.poll(titleAsync).toBe("Windowed 2");
        await holdFullScreenDeadlineAsync(mainProcess, false);
        expect(await readWindowFillAsync(mainProcess)).toEqual(before);

        const box = await readViewBoxAsync(window);
        if (Object.isNull(box))
          throw new Error("The page's view has no box.");
        await readFirstFrameAsync(mainProcess, "addEventListener('pointermove', () => { globalThis.isPointed = true; })");
        let moves = 0;
        await expect(async () => {
          moves += 1;
          await window.mouse.move(box.x + 50 + moves % 2, box.y + 50);
          expect((await readFirstFrameAsync(mainProcess, "globalThis.isPointed === true"))?.value).toBe(true);
        }).toPass({ timeout: 20000 });
        await window.mouse.click(box.x + 50, box.y + 50);
        await expect.poll(titleAsync).toBe("Full 3");
        await pressInFirstViewAsync(mainProcess, "Escape");
        await expect.poll(titleAsync).toBe("Windowed 4");
        await expect.poll(() => readWindowFillAsync(mainProcess), { timeout: 10_000 }).toEqual(before);
      }
      finally {
        await stopServerAsync(server);
      }
    });

  test("a module's web view fills the display with its page's full screen on the person's own click, not on a script's or a relayed click's, and Escape, a tab switch, a navigation and closing its tab each put the window back as it was", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const pageKey = "document/pages.page/1";
    const noteKey = "document/notes.note/1";
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      await openFullScreenPageAsync(window, origin);
      const id = await view(window, 0).getAttribute("data-view");
      const before = await readWindowFillAsync(mainProcess);

      await markCoveredFramesAsync(window);
      const scripted = await readFirstViewAsync(mainProcess, "document.getElementById('v').requestFullscreen().then(() => 'full', () => 'refused')");
      const changes = scripted === "refused" ? 0 : 2;
      await expect(view(window, 0)).toHaveText(`Windowed ${changes}`);
      await requestAsync(window, "pages.click", { view: 0, x: 50, y: 50 });
      await expect(view(window, 0)).toHaveText(`Windowed ${changes + 2}`);
      expect(await readFirstViewAsync(mainProcess, "document.fullscreenElement === null")).toBe(true);
      await expect(window.locator("html")).not.toHaveAttribute("data-was-covered");
      expect(await readWindowFillAsync(mainProcess)).toEqual(before);
      expect(await eventsAsync(window)).not.toContain(`${id} FullScreen`);
      expect(await eventsAsync(window)).not.toContain(`${id} RequestRefused`);

      await fillFromFirstViewAsync(mainProcess);
      await expect(window.locator("html")).toHaveAttribute("data-was-covered", "yes");
      await expect.poll(async () => JSON.stringify(await readFirstViewAsync(mainProcess, "[innerWidth, innerHeight]")) === JSON.stringify(await window.evaluate(() => [innerWidth, innerHeight])), { timeout: 10_000 }).toBe(true);
      await expect.poll(async () => (await eventsAsync(window)).filter(t => t === `${id} FullScreen`).length).toBe(1);
      await pressInFirstViewAsync(mainProcess, "Escape");
      await expect.poll(() => readWindowFillAsync(mainProcess), { timeout: 10_000 }).toEqual(before);
      await expect.poll(async () => (await eventsAsync(window)).filter(t => t === `${id} FullScreen`).length).toBe(2);
      await expect(view(window, 0)).toHaveText(`Windowed ${changes + 4}`);

      await fillFromFirstViewAsync(mainProcess);
      await TabDragFixture.tab(window, noteKey).dispatchEvent("click");
      await expect(window.locator("[data-fixture-content=notes-note-1]")).toBeVisible();
      await expect.poll(() => readWindowFillAsync(mainProcess), { timeout: 10_000 }).toEqual(before);
      await expect.poll(() => readFirstViewAsync(mainProcess, "document.title")).toBe(`Windowed ${changes + 6}`);
      expect(await clickInFirstViewAsync(mainProcess, 50, 50)).toBe(true);
      await expect.poll(() => readFirstViewAsync(mainProcess, "document.title")).toBe(`Windowed ${changes + 8}`);
      await expect.poll(() => readWindowFillAsync(mainProcess), { timeout: 10_000 }).toEqual(before);
      await TabDragFixture.tab(window, pageKey).click();
      await expect.poll(() => readPlacesAsync(window)).toEqual([[true, expect.anything()], [false, expect.anything()]]);
      await expect(view(window, 0)).toHaveText(`Windowed ${changes + 8}`);

      await fillFromFirstViewAsync(mainProcess);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/first` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("First page");
      await expect.poll(() => readWindowFillAsync(mainProcess), { timeout: 10_000 }).toEqual(before);

      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/full` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Windowed 0");
      await fillFromFirstViewAsync(mainProcess);
      await pressInFirstViewAsync(mainProcess, "W", [process.platform === "darwin" ? "meta" : "control"]);
      await expect(TabDragFixture.tab(window, pageKey)).toHaveCount(0);
      await expect.poll(() => readWindowFillAsync(mainProcess), { timeout: 10_000 }).toEqual(before);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a page that isn't let in stays unseen while it waits to leave full screen, and its view shows again however that ends", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      await openFullScreenPageAsync(window, origin);
      const before = await readWindowFillAsync(mainProcess);
      const reopenAsync = async (): Promise<void> => {
        expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/full` })).toEqual({ kind: "Started", origin: null });
        await expect(view(window, 0)).toHaveText("Windowed 0");
      };
      const ends: readonly (() => Promise<void>)[] = [
        () => new FullScreenExitFixture(mainProcess).holdHostsEscapeAsync(false),
        async () => {
          await readFirstViewAsync(mainProcess, "document.exitFullscreen().then(() => true)");
        },
        async () => {
          expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/first` })).toEqual({ kind: "Started", origin: null });
          await expect(view(window, 0)).toHaveText("First page");
          await reopenAsync();
        },
        async () => {
          expect(await crashFirstViewAsync(mainProcess)).toBe(true);
          await expect(view(window, 0)).toHaveAttribute("data-event", "Crashed");
          await reopenAsync();
        }
      ];
      await markCoveredFramesAsync(window);
      const waitAsync = async (message: string): Promise<void> => {
        await new FullScreenExitFixture(mainProcess).holdHostsEscapeAsync(true);
        await requestAsync(window, "pages.click", { view: 0, x: 50, y: 50 });
        await expect.poll(() => readFullScreenViewAsync(window), { message }).toBe("full screen, hidden, covers nothing");
      };
      for (const [index, endAsync] of ends.entries()) {
        await waitAsync(`waits, end ${index}`);
        await endAsync();
        await expect.poll(() => readFullScreenViewAsync(window), { message: `ended, end ${index}` }).toBe("in place, visible, covers nothing");
      }

      await expect(window.locator("html")).not.toHaveAttribute("data-was-covered");
      await new FullScreenExitFixture(mainProcess).holdHostsEscapeAsync(false);
      await fillFromFirstViewAsync(mainProcess);
      await expect.poll(() => readFullScreenViewAsync(window)).toBe("full screen, visible, covers");
      await expect(window.locator("html")).toHaveAttribute("data-was-covered", "yes");
      await pressEscapeInWindowAsync(mainProcess);
      await expect.poll(() => readWindowFillAsync(mainProcess), { timeout: 10_000 }).toEqual(before);
      await expect.poll(() => readFullScreenViewAsync(window)).toBe("in place, visible, covers nothing");

      await waitAsync("waits before its tab closes");
      await pressInFirstViewAsync(mainProcess, "W", [process.platform === "darwin" ? "meta" : "control"]);
      await expect(TabDragFixture.tab(window, "document/pages.page/1")).toHaveCount(0);
      await expect.poll(() => readFullScreenViewAsync(window)).toBe("in place, gone, covers nothing");
      expect(await readWindowFillAsync(mainProcess)).toEqual(before);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a full-screen page's site and how to leave show above it for a few seconds, and again when the pointer reaches the top", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      await openFullScreenPageAsync(window, `http://${host}:${portOf(server)}`);
      const notice = window.locator(".nol-page-full-screen-notice");
      await expect(notice).toHaveCount(0);

      await fillFromFirstViewAsync(mainProcess);
      await expect(notice).toBeVisible();
      await expect(notice).toContainText(`${host}:${portOf(server)}`);
      await expect(notice).toContainText("Press Esc to exit full screen");
      await expect(notice).toHaveCount(0, { timeout: 10_000 });
      await window.mouse.move(200, 200);
      await window.mouse.move(200, 1);
      await expect(notice).toBeVisible();
      await pressEscapeInWindowAsync(mainProcess);
      await expect(notice).toHaveCount(0);
      await expect.poll(async () => (await readWindowFillAsync(mainProcess))?.isFull, { timeout: 10_000 }).toBe(false);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  for (const frameTop of [-100, 500])
    test(`a full-screen page's notice comes back only at the window's own top, also with a frame of another site that starts ${frameTop} pixels below it`, async ({ mainProcess }) => {
      const window = mainProcess.window;
      const server = await startServerAsync();
      try {
        const origin = `http://${host}:${portOf(server)}`;
        const page = `${origin}/full-framed?${frameTop}`;
        const notice = window.locator(".nol-page-full-screen-notice");
        await openFullScreenPageAsync(window, origin);
        await requestAsync(window, "pages.allow", [origin, `http://localhost:${portOf(server)}`]);
        expect(await requestAsync(window, "pages.navigate", { view: 0, url: page })).toEqual({ kind: "Started", origin: null });
        await expect.poll(async () => (await mainProcess.readFrameInViewAtAsync(page, "document.title"))?.value).toBe("First page");
        await mainProcess.readFrameInViewAtAsync(page, "addEventListener(\"pointermove\", event => { globalThis.pointerTop = event.clientY; })");
        await fillFromFirstViewAsync(mainProcess);
        await expect(notice).toBeVisible();
        await expect(notice).toHaveCount(0, { timeout: 10_000 });

        const top = Math.max(frameTop, 50);
        let moves = 0;
        await expect(async () => {
          moves += 1;
          await window.mouse.move(200 + moves % 2, top);
          expect((await mainProcess.readFrameInViewAtAsync(page, "globalThis.pointerTop"))?.value).toBe(top - frameTop);
        }).toPass({ timeout: 20_000 });
        await expect(notice).toHaveCount(0);
        await window.mouse.move(200, 1);
        await expect(notice).toBeVisible();
        await pressEscapeInWindowAsync(mainProcess);
        await expect.poll(async () => (await readWindowFillAsync(mainProcess))?.isFull, { timeout: 10_000 }).toBe(false);
      }
      finally {
        await stopServerAsync(server);
      }
    });

  test("the app's search takes typing after a shortcut leaves a page's full screen", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      await openFullScreenPageAsync(window, `http://${host}:${portOf(server)}`);
      await fillFromFirstViewAsync(mainProcess);
      await pressInFirstViewAsync(mainProcess, "K", [process.platform === "darwin" ? "meta" : "control"]);

      const search = window.getByRole("combobox", { name: /^Search / });
      await expect(search).toBeFocused();
      await window.keyboard.type("note");
      await expect(search).toHaveValue("note");
    }
    finally {
      await stopServerAsync(server);
    }
  });

  for (const command of FullScreenCommand.all)
    test(`${command.name} from a full-screen page runs once the document has left, and what it focuses gets the next key`, async ({ mainProcess }) => {
      test.skip(process.platform === "darwin" && command === FullScreenCommand.menu, "macOS has no menus in the window.");
      const window = mainProcess.window;
      const server = await startServerAsync();
      try {
        await openFullScreenPageAsync(window, `http://${host}:${portOf(server)}`);
        await fillFromFirstViewAsync(mainProcess);
        const exit = new FullScreenExitFixture(mainProcess);
        await exit.holdAsync();

        await pressInFirstViewAsync(mainProcess, command.key, [...command.modifiers]);
        await exit.waitUntilAskedAsync();
        expect(await window.locator(command.target).evaluateAll(all => all.some(t => t.matches(":focus")))).toBe(false);
        await exit.releaseAsync();

        await expect.poll(() => exit.hasFocusAsync(command.target)).toBe(true);
        await exit.typeIntoAsync(command.target);
      }
      finally {
        await stopServerAsync(server);
      }
    });

  test("two shortcuts pressed while the document leaves full screen both run, in order", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      await openFullScreenPageAsync(window, `http://${host}:${portOf(server)}`);
      await fillFromFirstViewAsync(mainProcess);
      const exit = new FullScreenExitFixture(mainProcess);
      await exit.holdAsync();
      await exit.noteFocusAsync(FullScreenCommand.regions.target);

      await pressInFirstViewAsync(mainProcess, "F6");
      await pressInFirstViewAsync(mainProcess, "F6", ["shift"]);
      await exit.waitUntilAskedAsync();
      await exit.releaseAsync();

      await expect(window.locator("html")).toHaveAttribute("data-focus-passed", "yes");
      await expect.poll(() => readFirstViewAsync(mainProcess, "document.hasFocus()")).toBe(true);
      expect(await window.evaluate(() => document.activeElement?.tagName)).toBe("WEBVIEW");
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("the question before quitting shows once the document has left a page's full screen, and has the focus", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const target = "[data-nol-quit=Wait]";
    const server = await startServerAsync();
    try {
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await ClockWorkFixture.beginAsync(mainProcess);
      await openFullScreenPageAsync(window, `http://${host}:${portOf(server)}`);
      await fillFromFirstViewAsync(mainProcess);
      const exit = new FullScreenExitFixture(mainProcess);
      await exit.holdAsync();

      await mainProcess.application.evaluate(({ app }) => app.quit());
      await exit.waitUntilAskedAsync();
      await expect(window.locator(target)).toHaveCount(0);
      await exit.releaseAsync();

      await expect.poll(() => exit.hasFocusAsync(target)).toBe(true);
      await exit.typeIntoAsync(target);
      await window.keyboard.press("Escape");
      await expect(window.locator(target)).toHaveCount(0);
      await ClockWorkFixture.finishAsync(mainProcess.dataDirectory);
      await expect.poll(() => ClockWorkFixture.readAsync(mainProcess.dataDirectory), { timeout: ClockWorkFixture.TIMEOUT, intervals: [ClockWorkFixture.INTERVAL] }).toEqual([]);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a quit while work runs is asked in a message box when the document never leaves a page's full screen, and quits by its answer", async ({ mainProcess }) => {
    test.skip(process.platform === "darwin", "On macOS the engine takes the document out of full screen with the window, whatever the document does.");
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await ClockWorkFixture.beginAsync(mainProcess);
      await openFullScreenPageAsync(window, `http://${host}:${portOf(server)}`);
      await fillFromFirstViewAsync(mainProcess);
      const exit = new FullScreenExitFixture(mainProcess);
      await exit.holdAsync();
      await mainProcess.application.evaluate(({ dialog }) => {
        const asked: string[] = [];
        globalThis.desktopAskedBoxes = asked;
        dialog.showMessageBox = (first: unknown, second?: unknown) => {
          const options = second ?? first;
          asked.push(typeof options === "object" && options !== null && "message" in options ? String(options.message) : "");
          return Promise.resolve({ response: asked.length === 1 ? 2 : 1, checkboxChecked: false });
        };
      });

      await mainProcess.application.evaluate(({ app }) => app.quit());
      await exit.waitUntilAskedAsync();
      await expect.poll(() => mainProcess.application.evaluate(() => globalThis.desktopAskedBoxes), { timeout: 20_000 }).toEqual(["Work is still running"]);
      expect(await mainProcess.isVisibleAsync()).toBe(true);
      expect(await window.evaluate(() => document.fullscreenElement?.tagName)).toBe("WEBVIEW");
      const child = mainProcess.application.process();
      const ended = new Promise<number | null>(resolve => child.once("exit", resolve));
      await mainProcess.application.evaluate(({ app }) => app.quit());

      expect(await ended).toBe(0);
      expect(mainProcess.acceptFailures(/^main: \S+ The window's page didn't show the question about work in progress within 5 s, so a message box asks it\.$/)).toHaveLength(2);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("the message box about a quit goes away without an answer once the window can show the question, so one answer there settles it", async ({ mainProcess }) => {
    test.skip(process.platform === "darwin", "On macOS the engine takes the document out of full screen with the window, whatever the document does.");
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await ClockWorkFixture.beginAsync(mainProcess);
      await openFullScreenPageAsync(window, `http://${host}:${portOf(server)}`);
      await fillFromFirstViewAsync(mainProcess);
      const exit = new FullScreenExitFixture(mainProcess);
      await exit.holdAsync();
      await mainProcess.application.evaluate(({ dialog }) => {
        const asked: string[] = [];
        globalThis.desktopAskedBoxes = asked;
        dialog.showMessageBox = (first: unknown, second?: unknown) => {
          const options = second ?? first;
          asked.push("opened");
          return new Promise(resolve => {
            if (typeof options === "object" && options !== null && "signal" in options && options.signal instanceof AbortSignal)
              options.signal.addEventListener("abort", () => {
                asked.push("gone");
                resolve({ response: 1, checkboxChecked: false });
              });
          });
        };
      });
      const readBoxes = (): Promise<string[] | undefined> => mainProcess.application.evaluate(() => globalThis.desktopAskedBoxes);
      const asking = window.getByRole("dialog", { name: "Work is still running" });

      await mainProcess.application.evaluate(({ app }) => app.quit());
      await exit.waitUntilAskedAsync();
      await expect.poll(readBoxes, { timeout: 20_000 }).toEqual(["opened"]);
      await expect(asking).toHaveCount(0);
      await exit.releaseAsync();
      await expect(asking).toBeVisible();
      await expect.poll(readBoxes).toEqual(["opened", "gone"]);
      const child = mainProcess.application.process();
      const ended = new Promise<number | null>(resolve => child.once("exit", resolve));
      await asking.getByRole("button", { name: "Cancel" }).click();
      await expect(asking).toHaveCount(0);
      expect(await mainProcess.isVisibleAsync()).toBe(true);
      await mainProcess.application.evaluate(({ app }) => app.quit());
      await expect(asking).toBeVisible();
      expect(await readBoxes()).toEqual(["opened", "gone"]);
      await asking.getByRole("button", { name: "Stop the work and quit" }).click();

      expect(await ended).toBe(0);
      expect(mainProcess.acceptFailures(/^main: \S+ The window's page didn't show the question about work in progress within 5 s, so a message box asks it\.$/)).toHaveLength(1);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  for (const command of [FullScreenCommand.regions, FullScreenCommand.nextTab, FullScreenCommand.closeTab])
    test(`${command.name} runs and moves the focus while the full-screen page hangs`, async ({ mainProcess }) => {
      const window = mainProcess.window;
      const server = await startServerAsync();
      try {
        await openFullScreenPageAsync(window, `http://${host}:${portOf(server)}`);
        await fillFromFirstViewAsync(mainProcess);
        const exit = new FullScreenExitFixture(mainProcess);
        const hasAnswered = await hangFirstViewAsync(mainProcess);

        await pressInHungViewAsync(mainProcess, command.key, command.modifiers);

        await expect.poll(() => exit.hasFocusAsync(command.target), { timeout: 4_000 }).toBe(true);
        await exit.typeIntoAsync(command.target);
        expect(hasAnswered(), "the page still hangs").toBe(false);
      }
      finally {
        await stopServerAsync(server);
      }
    });

  test("a page that hangs in full screen can't keep the window: a tab switch, an app shortcut, Escape in the window and a close each put it back at once", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    const search = window.getByRole("combobox", { name: /^Search / });
    const ways: readonly (() => Promise<void>)[] = [
      () => TabDragFixture.tab(window, "document/notes.note/1").dispatchEvent("click"),
      () => pressInHungViewAsync(mainProcess, "K"),
      () => pressEscapeInWindowAsync(mainProcess),
      () => pressInHungViewAsync(mainProcess, "W")
    ];
    try {
      await openFullScreenPageAsync(window, `http://${host}:${portOf(server)}`);
      const before = await readWindowFillAsync(mainProcess);
      for (const [index, leaveAsync] of ways.entries()) {
        await fillFromFirstViewAsync(mainProcess);
        const hasAnswered = await hangFirstViewAsync(mainProcess);
        await leaveAsync();
        await expect.poll(() => readWindowFillAsync(mainProcess), { message: `way ${index}`, timeout: 4_000 }).toEqual(before);
        await expect.poll(() => window.evaluate(() => document.fullscreenElement === null), { message: `the window's page, way ${index}`, timeout: 4_000 }).toBe(true);
        expect(hasAnswered(), `the page still hangs, way ${index}`).toBe(false);
        if (index === ways.length - 1)
          break;
        if (index === 1) {
          await expect(search).toBeFocused();
          await window.keyboard.type("note");
          await expect(search).toHaveValue("note");
          expect(hasAnswered()).toBe(false);
        }
        await expect.poll(() => readFirstViewAsync(mainProcess, "document.fullscreenElement === null"), { message: `the page after its hang, way ${index}`, timeout: 15_000 }).toBe(true);
        if (index === 1) {
          await expect(search).toBeFocused();
          await window.keyboard.press("Escape");
          await expect(search).toHaveCount(0);
        }
        await TabDragFixture.tab(window, "document/pages.page/1").click();
        await expect.poll(() => readPlacesAsync(window)).toEqual([[true, expect.anything()], [false, expect.anything()]]);
      }
      await expect(TabDragFixture.tab(window, "document/pages.page/1")).toHaveCount(0);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("Escape puts a maximized window back maximized", async ({ mainProcess }) => {
    test.skip(process.platform === "linux", "The Linux workflows' display has no window manager to maximize a window.");
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      await openFullScreenPageAsync(window, `http://${host}:${portOf(server)}`);
      await mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.maximize());
      await expect.poll(async () => (await readWindowFillAsync(mainProcess))?.isMaximized).toBe(true);
      const maximized = await readWindowFillAsync(mainProcess);

      await fillFromFirstViewAsync(mainProcess);
      await pressInFirstViewAsync(mainProcess, "Escape");

      await expect.poll(() => readWindowFillAsync(mainProcess), { timeout: 10_000 }).toEqual(maximized);
      await mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.unmaximize());
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a page that goes in and out of full screen while macOS still moves the window ends as it was last", async ({ mainProcess }) => {
    test.skip(process.platform !== "darwin", "Only macOS moves a window into and out of full screen with an animation.");
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      await openFullScreenPageAsync(window, `http://${host}:${portOf(server)}`);
      await noteWindowEventsAsync(mainProcess);
      const before = await readWindowFillAsync(mainProcess);

      await leaveAsItEntersAsync(mainProcess);
      expect(await clickInFirstViewAsync(mainProcess, 50, 50)).toBe(true);
      await expect.poll(() => readWindowEventsAsync(mainProcess), { timeout: 10_000 }).toBe("entered,left");
      await expect.poll(() => readWindowFillAsync(mainProcess)).toEqual(before);
      await expect.poll(() => readFirstViewAsync(mainProcess, "document.fullscreenElement === null")).toBe(true);

      await leaveAsItEntersAsync(mainProcess);
      expect(await clickInFirstViewAsync(mainProcess, 50, 50)).toBe(true);
      await expect.poll(() => readFirstViewAsync(mainProcess, "document.title")).toBe("Windowed 4");
      expect(await clickInFirstViewAsync(mainProcess, 50, 50)).toBe(true);
      await expect.poll(() => readWindowEventsAsync(mainProcess), { timeout: 10_000 }).toBe("entered,left,entered,left,entered");
      const filled = await readWindowFillAsync(mainProcess);
      expect([filled?.isFull, filled?.bounds]).toEqual([true, before?.display]);
      expect(await readFirstViewAsync(mainProcess, "document.fullscreenElement?.id ?? null")).toBe("v");

      await pressInFirstViewAsync(mainProcess, "Escape");
      await expect.poll(() => readWindowEventsAsync(mainProcess), { timeout: 10_000 }).toBe("entered,left,entered,left,entered,left");
      await expect.poll(() => readWindowFillAsync(mainProcess)).toEqual(before);
      await expect.poll(() => window.evaluate(() => document.fullscreenElement === null)).toBe(true);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  for (const isStopped of [false, true])
    test(`a page${isStopped ? " that keeps the change to itself" : ""} turns dark in the frame it leaves full screen in, only until the window is back on macOS`, async ({ mainProcess }) => {
      test.skip(process.platform !== "darwin", "Only macOS moves a window into and out of full screen with an animation.");
      const server = await startServerAsync();
      try {
        await openFullScreenPageAsync(mainProcess.window, `http://${host}:${portOf(server)}`);
        await fillFromFirstViewAsync(mainProcess);
        await expect.poll(() => readFirstViewAsync(mainProcess, "document.adoptedStyleSheets.length"), { timeout: 10_000 }).toBe(1);
        await readFirstViewAsync(mainProcess, `(() => {
          const read = () => { const s = getComputedStyle(document.documentElement, "::after"); return [s.position, s.width === innerWidth + "px", s.height === innerHeight + "px", s.backgroundColor, s.pointerEvents, s.visibility].join(); };
          document.getElementById("v").addEventListener("fullscreenchange", event => { globalThis.left = read(); if (${isStopped}) event.stopPropagation(); }, { once: true });
        })()`);

        await pressInFirstViewAsync(mainProcess, "Escape");

        await expect.poll(() => readFirstViewAsync(mainProcess, "globalThis.left ?? null")).toBe("fixed,true,true,rgb(0, 0, 0),none,visible");
        await expect.poll(() => readFirstViewAsync(mainProcess, "[document.adoptedStyleSheets.length, getComputedStyle(document.documentElement, '::after').content].join()")).toBe("0,none");
        await expect.poll(async () => (await readWindowFillAsync(mainProcess))?.isFull, { timeout: 10_000 }).toBe(false);
      }
      finally {
        await stopServerAsync(server);
      }
    });

  test("the dark cover follows the window while macOS moves it, and none of it is left in full screen or after it", async ({ mainProcess }) => {
    test.skip(process.platform !== "darwin", "Only macOS moves a window into and out of full screen with an animation.");
    const server = await startServerAsync();
    try {
      await openFullScreenPageAsync(mainProcess.window, `http://${host}:${portOf(server)}`);
      await noteCoverAsync(mainProcess);
      const before = await readWindowFillAsync(mainProcess);
      await expect.poll(() => isCoverLoadedAsync(mainProcess), { timeout: 10_000 }).toBe(true);

      expect(await clickInFirstViewAsync(mainProcess, 50, 50)).toBe(true);
      await expect.poll(async () => (await readWindowFillAsync(mainProcess))?.isFull, { timeout: 10_000 }).toBe(true);
      await expect.poll(() => readCoverNotesAsync(mainProcess), { timeout: 10_000 }).toEqual({ atChange: ["covers"], hasGrown: true, whileShown: "covers", now: "hidden" });
      await pressInFirstViewAsync(mainProcess, "Escape");

      await expect.poll(() => readWindowFillAsync(mainProcess), { timeout: 10_000 }).toEqual(before);
      await expect.poll(() => readCoverNotesAsync(mainProcess), { timeout: 10_000 }).toEqual({ atChange: ["covers", "covers"], hasGrown: true, whileShown: "covers", now: "hidden" });
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a cover that isn't loaded as a page asks for full screen stays away for the whole move, also when the page turns it round, and covers the next one", async ({ mainProcess }) => {
    test.skip(process.platform !== "darwin", "Only macOS moves a window into and out of full screen with an animation.");
    const server = await startServerAsync();
    try {
      await holdCoverAsync(mainProcess);
      await openFullScreenPageAsync(mainProcess.window, `http://${host}:${portOf(server)}`);
      await noteCoverAsync(mainProcess);
      const before = await readWindowFillAsync(mainProcess);

      expect(await clickInFirstViewAsync(mainProcess, 50, 50)).toBe(true);
      await expect.poll(async () => (await readCoverNotesAsync(mainProcess)).atChange, { timeout: 10_000 }).toEqual(["hidden", "hidden"]);
      await expect.poll(() => readWindowFillAsync(mainProcess), { timeout: 10_000 }).toEqual(before);
      expect(await mainProcess.application.evaluate(() => Reflect.get(globalThis, "heldCover") as unknown)).toEqual({ hasShown: false });
      await expect.poll(() => readFirstViewAsync(mainProcess, "document.fullscreenElement === null")).toBe(true);
      await expect.poll(() => isCoverLoadedAsync(mainProcess), { timeout: 10_000 }).toBe(true);

      expect(await clickInFirstViewAsync(mainProcess, 50, 50)).toBe(true);
      await expect.poll(async () => (await readCoverNotesAsync(mainProcess)).atChange, { timeout: 10_000 }).toEqual(["hidden", "hidden", "covers"]);
      await expect.poll(async () => (await readWindowFillAsync(mainProcess))?.isFull, { timeout: 10_000 }).toBe(true);
      await pressInFirstViewAsync(mainProcess, "Escape");
      await expect.poll(() => readWindowFillAsync(mainProcess), { timeout: 10_000 }).toEqual(before);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("covers that can't load leave nothing behind on the window", async ({ mainProcess }) => {
    test.skip(process.platform !== "darwin", "Only macOS moves a window into and out of full screen with an animation.");
    const server = await startServerAsync();
    try {
      await failCoverLoadsAsync(mainProcess);
      const without = await readFailedCoversAsync(mainProcess);
      await openFullScreenPageAsync(mainProcess.window, `http://${host}:${portOf(server)}`);
      await noteWindowEventsAsync(mainProcess);

      expect(await clickInFirstViewAsync(mainProcess, 50, 50)).toBe(true);
      await expect.poll(() => readWindowEventsAsync(mainProcess), { timeout: 10_000 }).toBe("entered");
      await pressInFirstViewAsync(mainProcess, "Escape");

      await expect.poll(() => readWindowEventsAsync(mainProcess), { timeout: 10_000 }).toBe("entered,left");
      expect(await readFailedCoversAsync(mainProcess)).toEqual({ ...Object(without), loads: 3 });
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("the keyboard stays in the page as it goes into full screen and as it leaves", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const isMac = process.platform === "darwin";
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      await openFullScreenPageAsync(window, origin);
      const before = await readWindowFillAsync(mainProcess);
      await readFirstViewAsync(mainProcess, "globalThis.typed = ''; addEventListener('keydown', event => { globalThis.typed += event.key; }); true");
      await expect.poll(() => focusFirstViewAsync(mainProcess)).toBe(true);

      await noteWindowEventsAsync(mainProcess);
      await fillFromFirstViewAsync(mainProcess);
      if (isMac)
        await expect.poll(() => readWindowEventsAsync(mainProcess), { timeout: 10_000 }).toBe("entered");
      await expect.poll(() => mainProcess.readKeyboardFrameAsync()).toBe(`${origin}/full`);
      await window.keyboard.type("in");
      await expect.poll(() => readFirstViewAsync(mainProcess, "globalThis.typed")).toBe("in");

      await readFirstViewAsync(mainProcess, "document.exitFullscreen().then(() => true)");
      await expect.poll(() => readWindowFillAsync(mainProcess), { timeout: 10_000 }).toEqual(before);
      if (isMac)
        await expect.poll(() => readWindowEventsAsync(mainProcess), { timeout: 10_000 }).toBe("entered,left");
      await expect.poll(() => mainProcess.readKeyboardFrameAsync()).toBe(`${origin}/full`);
      await window.keyboard.type("out");
      await expect.poll(() => readFirstViewAsync(mainProcess, "globalThis.typed")).toBe("inout");
    }
    finally {
      await stopServerAsync(server);
    }
  });

  for (const [move, moment] of [["enters", "asks"], ["enters", "moves"], ["leaves", "asks"], ["leaves", "moves"]] as const) {
    const when = moment === "asks" ? `as its page ${move} full screen` : `while the system moves it as its page ${move} full screen`;
    test.describe("where the person left the window", () => {
      test.use({ mainProcessWindowPlacement: true });

      test(`a window that is closed ${when} goes`, async ({ mainProcess }) => {
        const server = await startServerAsync();
        try {
          await expect(mainProcess.window.locator("[data-fixture-content=notes-list]")).toBeVisible();
          const ids = await mainProcess.readWindowIdsAsync();
          const opened = mainProcess.application.waitForEvent("window");
          await mainProcess.window.keyboard.press("ControlOrMeta+Shift+N");
          const second = await opened;
          await openFullScreenPageAsync(second, `http://${host}:${portOf(server)}`);
          const box = await readViewBoxAsync(second);
          if (Object.isNull(box))
            throw new Error("The page's view has no box.");
          await endAsItMovesAsync(mainProcess, "close", move, moment);

          await second.mouse.click(box.x + 50, box.y + 50);
          if (move === "leaves") {
            await expect.poll(() => readFirstViewAsync(mainProcess, "document.fullscreenElement?.id ?? null")).toBe("v");
            await expect.poll(() => isFirstViewsWindowFullAsync(mainProcess), { timeout: 10_000 }).toBe(true);
            await readFirstViewAsync(mainProcess, "void document.exitFullscreen(); true");
          }

          await expect.poll(() => mainProcess.readWindowIdsAsync(), { timeout: 10_000 }).toEqual(ids);
        }
        finally {
          await stopServerAsync(server);
        }
      });

      test(`the app with a window quits ${when}, and opens it as it was before`, async ({ mainProcess }) => {
        const server = await startServerAsync();
        const placed: IScreenPlace = { x: 40, y: 60, width: 900, height: 600 };
        const readAsync = (): Promise<IScreenPlace | undefined> => mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.getBounds());
        try {
          await openFullScreenPageAsync(mainProcess.window, `http://${host}:${portOf(server)}`);
          await mainProcess.application.evaluate(({ BrowserWindow }, bounds) => BrowserWindow.getAllWindows()[0]?.setBounds(bounds), placed);
          await expect.poll(readAsync).toEqual(placed);
          await endAsItMovesAsync(mainProcess, "quit", move, moment);

          const child = mainProcess.application.process();
          const exited = new Promise<number | null>(resolve => child.once("exit", resolve));
          const pressed = clickInFirstViewAsync(mainProcess, 50, 50).catch(() => true);
          if (move === "leaves") {
            await expect.poll(() => readFirstViewAsync(mainProcess, "document.fullscreenElement?.id ?? null")).toBe("v");
            await expect.poll(() => isFirstViewsWindowFullAsync(mainProcess), { timeout: 10_000 }).toBe(true);
            await pressInFirstViewAsync(mainProcess, "Escape").catch(() => undefined);
          }
          expect([await pressed, await exited]).toEqual([true, 0]);
          await mainProcess.startAfterExitAsync();

          await expect.poll(() => mainProcess.isVisibleAsync()).toBe(true);
          await expect.poll(readAsync).toEqual(placed);
          expect((await readWindowFillAsync(mainProcess))?.isFull).toBe(false);
        }
        finally {
          await stopServerAsync(server);
        }
      });
    });
  }

  test("a page covers a window that was already in full screen, and Escape leaves that window there", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      await openFullScreenPageAsync(window, `http://${host}:${portOf(server)}`);
      const before = await readWindowFillAsync(mainProcess);
      await mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setFullScreen(true));
      await expect.poll(async () => {
        const filled = await readWindowFillAsync(mainProcess);
        return [filled?.isFull, process.platform === "linux" ? filled?.bounds : null];
      }, { timeout: 10_000 }).toEqual([true, process.platform === "linux" ? before?.bounds : null]);
      const full = await readWindowFillAsync(mainProcess);
      const inPlace = await readFirstViewAsync(mainProcess, "[innerWidth, innerHeight]");

      expect(await clickInFirstViewAsync(mainProcess, 50, 50)).toBe(true);
      await expect.poll(() => readFirstViewAsync(mainProcess, "document.fullscreenElement?.id ?? null")).toBe("v");
      await expect.poll(async () => JSON.stringify(await readFirstViewAsync(mainProcess, "[innerWidth, innerHeight]")) === JSON.stringify(await window.evaluate(() => [innerWidth, innerHeight])), { timeout: 10_000 }).toBe(true);
      await expect.poll(() => window.evaluate(() => document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.tagName)).toBe("WEBVIEW");
      await expect(window.locator(".nol-page-full-screen-notice")).toBeVisible();
      expect(await readWindowFillAsync(mainProcess)).toEqual(full);
      for (const key of ["Escape", "Escape", "a"])
        await pressInFirstViewAsync(mainProcess, key);

      await expect.poll(() => readFirstViewAsync(mainProcess, "[innerWidth, innerHeight]"), { timeout: 10_000 }).toEqual(inPlace);
      expect(await readWindowFillAsync(mainProcess)).toEqual(full);
      await expect.poll(() => readFirstViewAsync(mainProcess, "document.fullscreenElement === null"), { timeout: 10_000 }).toBe(true);

      expect(await clickInFirstViewAsync(mainProcess, 50, 50)).toBe(true);
      await expect.poll(() => readFirstViewAsync(mainProcess, "document.fullscreenElement?.id ?? null")).toBe("v");
      await mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setFullScreen(false));
      await pressInFirstViewAsync(mainProcess, "Escape");
      await expect.poll(() => readWindowFillAsync(mainProcess).then(withoutMacPlace), { timeout: 10_000 }).toEqual(withoutMacPlace(before));
      await expect.poll(() => window.evaluate(() => document.fullscreenElement === null), { timeout: 10_000 }).toBe(true);
      await expect.poll(() => readFirstViewAsync(mainProcess, "document.fullscreenElement === null"), { timeout: 10_000 }).toBe(true);
      await expect.poll(() => readFirstViewAsync(mainProcess, "[innerWidth, innerHeight]"), { timeout: 10_000 }).toEqual(inPlace);
      await mainProcess.application.evaluate(({ BrowserWindow }, bounds) => {
        if (bounds !== undefined)
          BrowserWindow.getAllWindows()[0]?.setBounds(bounds);
      }, before?.bounds);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a second view's page takes the window over from the first's, and once either leaves both views are back in their places", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      const [firstUrl, sideUrl] = [`${origin}/full`, `${origin}/full?side`];
      const side = window.locator("[data-tab-content=\"view/pages.side/1\"] [data-fixture-content=pages-view-0]");
      await openFullScreenPageAsync(window, origin);
      const firstId = await view(window, 0).getAttribute("data-view");
      await CommandSearchFixture.searchAsync(window, "Open the side page");
      await window.keyboard.press("Enter");
      await expect(side).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 2, url: sideUrl })).toEqual({ kind: "Started", origin: null });
      await expect(side).toHaveText("Windowed 0");
      const sideId = await side.getAttribute("data-view");
      const before = await readWindowFillAsync(mainProcess);
      const places = await readPlacesAsync(window);
      const ends: readonly (() => Promise<unknown>)[] = [
        () => runInViewAtAsync(mainProcess, sideUrl, "document.exitFullscreen().then(() => true)"),
        () => runInViewAtAsync(mainProcess, firstUrl, "document.exitFullscreen().then(() => true)"),
        () => pressEscapeInWindowAsync(mainProcess)
      ];
      await noteWindowEventsAsync(mainProcess);
      const stillAsync = async (event: "entered" | "left"): Promise<void> => {
        if (process.platform === "darwin")
          await expect.poll(async () => (await readWindowEventsAsync(mainProcess)).split(",").at(-1), { timeout: 10_000 }).toBe(event);
      };
      for (const [index, endAsync] of ends.entries()) {
        expect(await clickInViewAtAsync(mainProcess, sideUrl, 20, 300)).toBe(true);
        expect(await clickInViewAtAsync(mainProcess, firstUrl, 50, 50)).toBe(true);
        await expect.poll(() => readCoveringViewAsync(window), { message: `the first page covers, end ${index}` }).toBe(firstId);
        await stillAsync("entered");
        expect(await runInViewAtAsync(mainProcess, sideUrl, "document.getElementById('v').requestFullscreen().then(() => 'full', error => String(error))")).toBe("full");
        await expect.poll(() => readCoveringViewAsync(window), { message: `the second page covers, end ${index}` }).toBe(sideId);

        await endAsync();
        for (const url of [firstUrl, sideUrl])
          await expect.poll(() => runInViewAtAsync(mainProcess, url, "document.fullscreenElement === null"), { message: `${url} left, end ${index}` }).toBe(true);
        await expect.poll(() => readWindowFillAsync(mainProcess), { timeout: 10_000 }).toEqual(before);
        await expect.poll(() => readPlacesAsync(window)).toEqual(places);
        await expect(window.locator("[popover]").filter({ has: window.locator("webview") })).toHaveCount(0);
        await stillAsync("left");
      }
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a second view's page that asks for full screen while macOS moves the window for the first's isn't let in, and the first stays until it leaves", async ({ mainProcess }) => {
    test.skip(process.platform !== "darwin", "Only macOS moves a window into and out of full screen with an animation.");
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      const [firstUrl, sideUrl] = [`${origin}/full`, `${origin}/full?side`];
      const side = window.locator("[data-tab-content=\"view/pages.side/1\"] [data-fixture-content=pages-view-0]");
      await openFullScreenPageAsync(window, origin);
      const firstId = await view(window, 0).getAttribute("data-view");
      await CommandSearchFixture.searchAsync(window, "Open the side page");
      await window.keyboard.press("Enter");
      await expect(side).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);
      expect(await requestAsync(window, "pages.navigate", { view: 2, url: sideUrl })).toEqual({ kind: "Started", origin: null });
      await expect(side).toHaveText("Windowed 0");
      const before = await readWindowFillAsync(mainProcess);
      const places = await readPlacesAsync(window);
      await noteWindowEventsAsync(mainProcess);
      await mainProcess.application.evaluate(({ BrowserWindow, webContents }, second) => {
        const asker = webContents.getAllWebContents().find(t => t.getType() === "webview" && t.getURL() === second);
        const notes: unknown = Reflect.get(globalThis, "windowNotes");
        const note = (outcome: unknown): void => {
          if (Array.isArray(notes))
            notes.push(`second ${String(outcome)}`);
        };
        const askAsync = async (): Promise<void> => {
          note(await asker?.executeJavaScript("globalThis.hasLeft = new Promise(resolve => document.addEventListener('fullscreenchange', () => { if (document.fullscreenElement === null) resolve('out'); })); document.getElementById('v').requestFullscreen().then(() => 'in')", true));
          note(await asker?.executeJavaScript("globalThis.hasLeft"));
        };
        const window = BrowserWindow.getAllWindows()[0];
        if (window === undefined)
          return;
        const fill = window.setFullScreen.bind(window);
        window.setFullScreen = isFull => {
          window.setFullScreen = fill;
          fill(isFull);
          void askAsync().catch(note);
        };
      }, sideUrl);

      expect(await clickInViewAtAsync(mainProcess, sideUrl, 20, 300)).toBe(true);
      expect(await clickInViewAtAsync(mainProcess, firstUrl, 50, 50)).toBe(true);
      await expect.poll(() => readWindowEventsAsync(mainProcess), { timeout: 10_000 }).toBe("second in,entered,second out");
      expect(await runInViewAtAsync(mainProcess, sideUrl, "document.fullscreenElement === null")).toBe(true);
      expect(await runInViewAtAsync(mainProcess, firstUrl, "document.fullscreenElement?.id ?? null")).toBe("v");
      await expect.poll(() => readFillingViewsAsync(window)).toEqual([firstId]);

      await pressEscapeInWindowAsync(mainProcess);
      await expect.poll(() => readWindowEventsAsync(mainProcess), { timeout: 10_000 }).toBe("second in,entered,second out,left");
      await expect.poll(() => readWindowFillAsync(mainProcess)).toEqual(before);
      await expect.poll(() => runInViewAtAsync(mainProcess, firstUrl, "document.fullscreenElement === null")).toBe(true);
      await expect.poll(() => readPlacesAsync(window)).toEqual(places);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a module's filter blocks the request it names while the page's others load, its script runs before the page's own and in its frame of the same origin, its style wins over the page's, and a view turned off loads everything again", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin]);
      const filter = { blocked: ["/ads/"], styles: "#ad { display: none !important; }", script: "globalThis.fixed = 1; // a closing comment" };
      const showAsync = async (url: string, shown: string = url): Promise<unknown> => {
        filterRequests.length = 0;
        expect(await requestAsync(window, "pages.navigate", { view: 0, url })).toEqual({ kind: "Started", origin: null });
        await expect.poll(() => readFirstViewAddressAsync(mainProcess)).toEqual({ address: shown, isLoading: false });
        return readFirstViewAsync(mainProcess, filteredScript);
      };

      await requestAsync(window, "pages.filter", { ...filter, isFiltered: true });
      expect(await showAsync(`${origin}/filtered?on`)).toEqual(["1", "true", "/wanted.js", "none", "block", "1"]);
      expect(filterRequests).toEqual(["/wanted.js"]);
      const judged = await requestAsync(window, "pages.filtered", null);
      expect(judged).toEqual(expect.arrayContaining([`Script ${origin}/ads/unwanted.js ${origin} ${origin}`, `Script ${origin}/wanted.js ${origin} ${origin}`, `SubFrame ${origin}/filtered-frame ${origin} ${origin}`]));
      expect(judged).toHaveLength(3);

      await requestAsync(window, "pages.filter", { ...filter, isFiltered: false });
      expect(await showAsync(`${origin}/filtered?off`)).toEqual(["undefined", "false", "/ads/unwanted.js /wanted.js", "block", "block", "undefined"]);
      expect(filterRequests).toEqual(["/ads/unwanted.js", "/wanted.js"]);
      expect(await requestAsync(window, "pages.filtered", null)).toEqual([]);

      await requestAsync(window, "pages.filter", { ...filter, script: "globalThis.fixed = (globalThis.fixed ?? 0) + 1;", isFiltered: true });
      const filtered = ["1", "true", "/wanted.js", "none", "block", "1"];
      expect(await showAsync(`${origin}/moved-filtered`, `${origin}/filtered?moved`)).toEqual(filtered);
      expect(await showAsync(`${origin}/first`)).toBeNull();
      expect(await showAsync(`${origin}/filtered?moved`)).toEqual(filtered);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a module's filter cuts parameters from a page's own address, a link's, a redirect's, a frame's and a script's request, which back, forward and reload keep, leaves a form's POST as it is and cuts an address a site needs whole only once", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await using server = await CutServerFixture.startAsync();
    const origin = server.origin;
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
    await CommandSearchFixture.searchAsync(window, "Open the page");
    await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
    await window.keyboard.press("Enter");
    await expect(view(window, 1)).toHaveAttribute("data-view", /./);
    await requestAsync(window, "pages.allow", [origin]);
    await requestAsync(window, "pages.filter", { blocked: [], cut: ["fbclid"], isFiltered: true });
    const showsAsync = async (address: string, ...requests: string[]): Promise<void> => {
      await expect(view(window, 0)).toHaveAttribute("data-address", `${origin}${address}`);
      await expect.poll(() => readFirstViewAddressAsync(mainProcess)).toEqual({ address: `${origin}${address}`, isLoading: false });
      await expect.poll(() => server.readNew()).toEqual(requests);
      server.passNew(requests.length);
    };
    const openAsync = async (path: string): Promise<void> => {
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}${path}` })).toEqual({ kind: "Started", origin: null });
    };
    const runAsync = (script: string): Promise<unknown> => readFirstViewAsync(mainProcess, `${script}; null`);

    await openAsync("/cut?id=1&fbclid=1&text=a%20+b#part");
    await showsAsync("/cut?id=1&text=a%20+b#part", "GET /cut?id=1&text=a%20+b", "GET /cut-frame?f=1");
    const entries = Number(await readFirstViewAsync(mainProcess, "history.length"));
    await runAsync("document.getElementById(\"link\").click()");
    await showsAsync("/cut?id=link#part", "GET /cut?id=link", "GET /cut-frame?f=1");
    await openAsync("/cut-moved?fbclid=1");
    await showsAsync("/cut?id=moved", "GET /cut-moved", "GET /cut?id=moved", "GET /cut-frame?f=1");
    expect(await readFirstViewAsync(mainProcess, "history.length")).toBe(entries + 2);
    await runAsync("history.back()");
    await showsAsync("/cut?id=link#part", "GET /cut?id=link", "GET /cut-frame?f=1");
    await runAsync("history.forward()");
    await showsAsync("/cut?id=moved", "GET /cut?id=moved", "GET /cut-frame?f=1");
    await runAsync("location.reload()");
    await showsAsync("/cut?id=moved", "GET /cut?id=moved", "GET /cut-frame?f=1");
    await runAsync("void fetch(\"/cut-data?a=1&fbclid=1\")");
    await showsAsync("/cut?id=moved", "GET /cut-data?a=1");
    await runAsync("document.forms[0].submit()");
    await showsAsync("/cut?id=form&fbclid=2", "POST /cut?id=form&fbclid=2 field=kept", "GET /cut-frame?f=1");
    await openAsync("/cut-needed?fbclid=1");
    await showsAsync("/cut-needed?fbclid=2", "GET /cut-needed", "GET /cut-needed?fbclid=2");

    await requestAsync(window, "pages.filter", { blocked: [], cut: ["fbclid"], isFiltered: false });
    await openAsync("/cut-whole?fbclid=1");
    await showsAsync("/cut-whole?fbclid=1", "GET /cut-whole?fbclid=1");
    expect(mainProcess.diagnostics).toEqual([]);
  });

  test("a profile's privacy settings keep another site's cookies from its requests, frames and sockets, cut the referrer, send Global Privacy Control and stop pings, leave an exempt site alone, clear one site's data, and no two sites' pages share a connection", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    server.keepAliveTimeout = 60_000;
    privacySockets.clear();
    try {
      const port = portOf(server);
      const [first, second, third] = ["a", "b", "c"].map(t => `http://${t}.localhost:${port}`);
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [first ?? null, second ?? null, third ?? null]);
      const openAsync = async (url: string): Promise<void> => {
        privacyRequests.length = 0;
        expect(await requestAsync(window, "pages.navigate", { view: 0, url })).toEqual({ kind: "Started", origin: null });
        await expect.poll(() => readFirstViewAddressAsync(mainProcess)).toEqual({ address: expect.stringMatching(new RegExp(`^${url.replace("?", "\\?")}`)), isLoading: false });
      };
      const showAsync = async (site: string | undefined, query: string, hasPing: boolean): Promise<readonly unknown[]> => {
        await openAsync(`${site ?? String.empty}/privacy-page?${query}`);
        await expect.poll(() => readFirstViewAsync(mainProcess, "globalThis.shown ?? null")).not.toBeNull();
        if (hasPing)
          await expect.poll(() => privacyRequests.some(t => t.startsWith("ping "))).toBe(true);
        return [await readFirstViewAsync(mainProcess, "globalThis.shown"), privacyRequests.filter(t => !t.startsWith("page ") && !t.startsWith("ping ")).sort()];
      };
      await openAsync(`${second ?? String.empty}/privacy-own`);
      const before = await showAsync(first, "before", true);
      await requestAsync(window, "pages.privacy", {
        thirdPartyCookies: "Block", referrer: "OriginAcrossOrigins", hyperlinkAuditing: false, globalPrivacyControl: true, exemptSites: ["c.localhost"]
      });
      const guarded = await showAsync(first, "guarded", false);
      const again = await showAsync(first, "again", false);
      const pings = privacyRequests.filter(t => t.startsWith("ping "));
      const exempt = await showAsync(third, "exempt", true);
      const back = await showAsync(first, "back", false);
      await openAsync(`${second ?? String.empty}/privacy-own`);
      const direct = [...privacyRequests];
      await requestAsync(window, "pages.clearSite", second ?? null);
      await openAsync(`${second ?? String.empty}/privacy-own?cleared`);
      const cleared = [...privacyRequests];
      await openAsync(`${first ?? String.empty}/privacy-own`);
      const kept = [...privacyRequests];

      const requests = (cookies: string, referrer: string, signal: string): readonly string[] =>
        [`frame ${cookies} ${referrer} ${signal}`, `image ${cookies} ${referrer} ${signal}`, `socket ${cookies} - ${signal}`];
      const isolated = [[["", "true"], "true"], requests("-", `${first ?? String.empty}/`, "1")];
      expect(before[1]).toEqual(requests("own=b", `${first ?? String.empty}/privacy-page?before`, "-").map(t => t.startsWith("socket") ? expect.stringMatching(/^socket own=b/) : t));
      expect(before[0]).toEqual([["own=b; kept=b", "undefined"], "undefined"]);
      expect([guarded, again, back]).toEqual([isolated, isolated, isolated]);
      expect(pings).toEqual([]);
      expect(exempt[0]).toEqual([["own=b; kept=b", "undefined"], "undefined"]);
      expect(exempt[1]).toEqual(["frame", "image", "socket"].map(t => expect.stringMatching(new RegExp(`^${t} own=b; kept=b ${t === "socket" ? "-" : `${third ?? String.empty}/privacy-page\\?exempt`} -$`))));
      expect([direct, cleared, kept]).toEqual([["own own=b; kept=b - 1"], ["own - - 1"], ["own own=a - 1"]]);
      const sharing = [...privacySockets.values()].filter(t => t.size > 1);
      expect([privacySockets.size > 1, sharing]).toEqual([true, []]);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a person's first click or key press in a page, also in a frame of another site, tells the module its origin once, and a script's click, a relayed one and Escape don't", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      const frameOrigin = `http://localhost:${portOf(server)}`;
      const page = `${origin}/framed?${encodeURIComponent(`${frameOrigin}/link-frame`)}`;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", [origin, frameOrigin]);
      const usesAsync = (): Promise<unknown> => requestAsync(window, "pages.uses", null);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: page })).toEqual({ kind: "Started", origin: null });
      await expect.poll(() => mainProcess.readFrameInViewAtAsync(page, "document.body.innerText")).toEqual({ address: `${frameOrigin}/link-frame`, value: "Out" });
      await expect(view(window, 0)).toHaveText("Framed");
      const box = await readViewBoxAsync(window);
      if (Object.isNull(box))
        throw new Error("The page's view has no box.");
      let moves = 0;
      await expect(async () => {
        moves += 1;
        await window.mouse.move(box.x + 30 + moves % 2, box.y + 70);
        expect((await mainProcess.readFrameInViewAtAsync(page, "globalThis.isPointed === true"))?.value).toBe(true);
      }).toPass({ timeout: 20000 });

      expect(await runInFirstViewAsync(mainProcess, "void document.body.click()")).toBe(true);
      await requestAsync(window, "pages.click", { view: 0, x: 30, y: 70 });
      await expect.poll(() => mainProcess.readFrameAddressInViewAtAsync(page)).toBe(`${frameOrigin}/first`);
      expect(await usesAsync()).toEqual([]);

      await window.mouse.click(box.x + 30, box.y + 70);
      await expect.poll(usesAsync).toEqual([origin]);
      await window.mouse.click(box.x + 30, box.y + 70);
      await requestAsync(window, "pages.navigate", { view: 0, url: `${frameOrigin}/links` });
      await expect(view(window, 0)).toHaveText("Links");
      await pressInFirstViewAsync(mainProcess, "Escape");
      expect(await usesAsync()).toEqual([origin]);
      await pressInFirstViewAsync(mainProcess, "a");
      await pressInFirstViewAsync(mainProcess, "b");
      await expect.poll(usesAsync).toEqual([origin, frameOrigin]);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a module hears the person's first click or Escape in a page while it waits for one: the page gets the click and not the Escape, a relayed click and key and full screen's Escape don't count, and the next Escape is the page's", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      const watch = window.locator("[data-fixture-button=pages-watch]");
      const heardAsync = (): Promise<unknown> => readFirstViewAsync(mainProcess, "globalThis.heard.join()");
      const clearAsync = (): Promise<unknown> => readFirstViewAsync(mainProcess, "globalThis.heard.splice(0).length");
      const listenAsync = (): Promise<unknown> => readFirstViewAsync(mainProcess,
        "globalThis.heard = []; for (const type of ['keydown', 'keyup', 'mousedown']) addEventListener(type, t => { if (t.isTrusted) globalThis.heard.push(t.key ?? type); }, true); 1");
      await openFullScreenPageAsync(window, origin);
      expect(await listenAsync()).toBe(1);

      await watch.dispatchEvent("click");
      await requestAsync(window, "pages.click", { view: 0, x: 5, y: 150 });
      await requestAsync(window, "pages.press", { view: 0, key: "Escape", code: "Escape", nativeKeyCode: 0 });
      await expect.poll(heardAsync).toBe("mousedown,Escape,Escape");
      expect(await clearAsync()).toBe(3);
      await expect(watch).toHaveAttribute("data-dismissals", String.empty);

      await pressInFirstViewAsync(mainProcess, "Escape");
      await expect(watch).toHaveAttribute("data-dismissals", "Escape ");
      expect(await heardAsync()).toBe(String.empty);
      await pressInFirstViewAsync(mainProcess, "Escape");
      await expect.poll(heardAsync).toBe("Escape,Escape");
      expect(await clearAsync()).toBe(2);

      await watch.dispatchEvent("click");
      expect(await clickInFirstViewAsync(mainProcess, 5, 150)).toBe(true);
      await expect(watch).toHaveAttribute("data-dismissals", "Escape Click ");
      await expect.poll(heardAsync).toBe("mousedown");

      await fillFromFirstViewAsync(mainProcess);
      await watch.dispatchEvent("click");
      await pressInFirstViewAsync(mainProcess, "Escape");
      await expect.poll(async () => (await readWindowFillAsync(mainProcess))?.isFull, { timeout: 10_000 }).toBe(false);
      await expect.poll(() => readFirstViewAsync(mainProcess, "document.fullscreenElement === null")).toBe(true);
      await expect(watch).toHaveAttribute("data-dismissals", "Escape Click ");
      await pressInFirstViewAsync(mainProcess, "Escape");
      await expect(watch).toHaveAttribute("data-dismissals", "Escape Click Escape ");

      await watch.dispatchEvent("click");
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/links` })).toEqual({ kind: "Started", origin: null });
      await expect(watch).toHaveAttribute("data-dismissals", "Escape Click Escape Navigation ");
      await expect(view(window, 0)).toHaveText("Links");
      expect(await listenAsync()).toBe(1);
      await pressInFirstViewAsync(mainProcess, "Escape");
      await expect.poll(heardAsync).toBe("Escape,Escape");
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a module hears the address of the link the person points at or reached with the keyboard, also in a frame of another site, and that it is gone, and none an agent's mouse or focus reached", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      const frameOrigin = `http://localhost:${portOf(server)}`;
      const page = `${origin}/framed?${encodeURIComponent(`${frameOrigin}/link-frame`)}`;
      const watch = window.locator("[data-fixture-button=pages-watch-links]");
      await openFullScreenPageAsync(window, origin);
      await requestAsync(window, "pages.allow", [origin, frameOrigin]);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: page })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Framed");
      await watch.dispatchEvent("click");
      await expect(watch).toHaveAttribute("data-links", "none ");
      const box = await readViewBoxAsync(window);
      if (Object.isNull(box))
        throw new Error("The page's view has no box.");
      let moves = 0;
      const pointAsync = (x: number, y: number, heard: string): Promise<void> => expect(async () => {
        moves += 1;
        await window.mouse.move(box.x + x + moves % 2, box.y + y);
        await expect(watch).toHaveAttribute("data-links", heard, { timeout: 500 });
        if (!heard.endsWith("none "))
          await expect(watch).toHaveAttribute("data-place", `${x + moves % 2} ${y}`, { timeout: 500 });
      }).toPass({ timeout: 20_000 });

      const framed = `none ${frameOrigin}/first none `;
      const afterFrame = `${framed}${frameOrigin}/first none `;
      const drawn = `${afterFrame}${frameOrigin}/drawn `;
      const afterDrawn = `${drawn}none ${frameOrigin}/drawn none `;
      const afterBoth = `${afterDrawn}${frameOrigin}/first none `;
      await pointAsync(30, 70, `none ${frameOrigin}/first `);
      await pointAsync(350, 70, framed);
      await pointAsync(31, 70, `${framed}${frameOrigin}/first `);
      await changeFramesAsync(mainProcess, "new Promise(resolve => document.body.append(Object.assign(document.createElement('iframe'), { src: '/first', onload: () => resolve(null) })))");
      await pointAsync(350, 70, afterFrame);
      await pointAsync(231, 70, drawn);
      await changeFramesAsync(mainProcess, "new Promise(resolve => document.body.append(Object.assign(document.createElement('iframe'), { src: '/first', onload: () => resolve(null) })))");
      await pointAsync(231, 70, drawn);
      await pointAsync(350, 70, `${drawn}none `);
      await requestAsync(window, "pages.move", { view: 0, x: 340, y: 70 });
      await pointAsync(231, 70, `${drawn}none ${frameOrigin}/drawn `);
      await pointAsync(350, 70, afterDrawn);
      await pointAsync(31, 70, `${afterDrawn}${frameOrigin}/first `);
      await changeFramesAsync(mainProcess, "new Promise(resolve => Object.assign(document.querySelector('iframe'), { src: '/second', onload: () => resolve(null) }))");
      await expect(watch).toHaveAttribute("data-links", afterBoth);

      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/links` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Links");
      await pointAsync(25, 25, `${afterBoth}${origin}/first `);
      await pointAsync(75, 25, `${afterBoth}${origin}/first none `);
      await requestAsync(window, "pages.move", { view: 0, x: 25, y: 25 });
      await requestAsync(window, "pages.focus", { view: 0, id: "l" });
      await requestAsync(window, "pages.move", { view: 0, x: 75, y: 25 });
      await pointAsync(125, 25, `${afterBoth}${origin}/first none ${origin}/second `);
      const afterAgent = `${afterBoth}${origin}/first none ${origin}/second none `;
      await pointAsync(75, 25, afterAgent);

      await pressInFirstViewAsync(mainProcess, "Tab", []);
      const reached = `${afterAgent}${origin}/second `;
      await expect(watch).toHaveAttribute("data-links", reached);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/first` })).toEqual({ kind: "Started", origin: null });
      await expect(watch).toHaveAttribute("data-links", `${reached}none `);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a module hears that a link is gone when the person goes over it and away faster than the page answers", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      const watch = window.locator("[data-fixture-button=pages-watch-links]");
      await openFullScreenPageAsync(window, origin);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/links` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Links");
      await watch.dispatchEvent("click");
      await expect(watch).toHaveAttribute("data-links", "none ");
      await runInFirstViewAsync(mainProcess, "addEventListener('mousemove', t => { globalThis.pointedAt = t.clientX; }, true)");
      const moveAsync = async (...places: readonly number[]): Promise<void> => {
        await mainProcess.application.evaluate(({ webContents }, places) => {
          const [page] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
          for (const x of places)
            page?.sendInputEvent({ type: x < 0 ? "mouseLeave" : "mouseMove", x, y: 25 });
        }, places);
        await expect.poll(() => readFirstViewAsync(mainProcess, "globalThis.pointedAt")).toBe(places.at(-1));
      };

      for (let round = 0; round < 8; round++) {
        await moveAsync(25);
        await expect(watch).toHaveAttribute("data-links", / \S+\/first $/);
        await moveAsync(-5, 26);
        for (const x of round % 2 === 0 ? [] : [27, 28, 29])
          await moveAsync(x);
        await moveAsync(75);
        await expect(watch, "The link stayed after the mouse left it.").toHaveAttribute("data-links", / none $/);
        await moveAsync(76);
      }
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a link in a closed shadow root is told after quick moves too, and gone once the person left it", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const origin = `http://${host}:${portOf(server)}`;
      const watch = window.locator("[data-fixture-button=pages-watch-links]");
      await openFullScreenPageAsync(window, origin);
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/links` })).toEqual({ kind: "Started", origin: null });
      await expect(view(window, 0)).toHaveText("Links");
      await watch.dispatchEvent("click");
      await expect(watch).toHaveAttribute("data-links", "none ");
      await runInFirstViewAsync(mainProcess, `{
        addEventListener("mousemove", t => { globalThis.pointedAt = t.clientX; }, true);
        const inner = document.createElement("section");
        inner.attachShadow({ mode: "closed" }).innerHTML = '<a href="/closed" style="display:block;width:50px;height:50px">C</a>';
        const outer = document.createElement("div");
        outer.attachShadow({ mode: "closed" }).append(inner);
        document.body.append(outer);
      }`);
      const moveAsync = async (...places: readonly number[]): Promise<void> => {
        await mainProcess.application.evaluate(({ webContents }, places) => {
          const [page] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
          for (const x of places)
            page?.sendInputEvent({ type: "mouseMove", x, y: 25 });
        }, places);
        await expect.poll(() => readFirstViewAsync(mainProcess, "globalThis.pointedAt")).toBe(places.at(-1));
      };

      for (let round = 0; round < 4; round++) {
        await moveAsync(25);
        await expect(watch).toHaveAttribute("data-links", / \S+\/first $/);
        await moveAsync(75, 175);
        await expect(watch, "The link in the closed root wasn't told.").toHaveAttribute("data-links", / \S+\/closed $/);
        await moveAsync(75);
        await expect(watch, "The link stayed after the mouse left it.").toHaveAttribute("data-links", / none $/);
      }
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a page can't hold the person's pointer", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      await openFullScreenPageAsync(window, `http://${host}:${portOf(server)}`);
      expect(await focusFirstViewAsync(mainProcess)).toBe(true);

      const answer = await mainProcess.application.evaluate(({ webContents }) => webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[0]
        ?.executeJavaScript("document.body.requestPointerLock().then(() => 'held', () => 'refused').then(t => `${t} ${document.pointerLockElement === null}`)", true));

      expect(answer).toBe("refused true");
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a module asks which sites still store something: a cookie, local storage, a database, a cache or a file counts, also after a restart, and the question asks no site for anything", async ({ mainProcess }) => {
    const server = await startServerAsync();
    const asked: string[] = [];
    let shown = String.empty;
    server.on("request", (request: IncomingMessage) => asked.push(`${request.headers.host ?? String.empty}${request.url ?? String.empty}`));
    const origins = ["cookie", "local", "database", "cache", "file", "emptied", "never"].map(t => `http://${t}.localhost:${portOf(server)}`);
    const [cookie, local, database, cache, file] = origins;
    const openAsync = async (): Promise<Page> => {
      const window = mainProcess.window;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      return window;
    };
    const storingAsync = async (window: Page): Promise<unknown> => {
      const before = asked.length;
      const answer = await requestAsync(window, "pages.storing", origins);
      expect(asked.slice(before).filter(t => !t.startsWith(`${shown}/`))).toEqual([]);
      return answer;
    };
    const scripts = [
      "document.cookie = 'a=1; path=/deep; max-age=9999'; 1",
      "localStorage.setItem('a', '1'); 1",
      "new Promise((done, fail) => { const request = indexedDB.open('d', 1); request.onupgradeneeded = () => request.result.createObjectStore('s'); request.onsuccess = () => { request.result.close(); done(1); }; request.onerror = () => fail(request.error); })",
      "caches.open('c').then(t => t.put('/x', new Response('hello'))).then(() => 1)",
      "navigator.storage.getDirectory().then(t => t.getFileHandle('f', { create: true })).then(t => t.createWritable()).then(async t => { await t.write('hello'); await t.close(); return 1; })",
      "sessionStorage.setItem('a', '1'); localStorage.setItem('a', '1'); localStorage.removeItem('a'); 1"
    ];
    try {
      const window = await openAsync();
      await requestAsync(window, "pages.allow", origins);
      expect(await storingAsync(window)).toEqual([]);
      for (const [index, script] of scripts.entries()) {
        const url = `${origins[index] ?? String.empty}/links`;
        expect(await requestAsync(window, "pages.navigate", { view: 0, url })).toEqual({ kind: "Started", origin: null });
        await expect.poll(() => readFirstViewAddressAsync(mainProcess)).toEqual({ address: url, isLoading: false });
        expect(await readFirstViewAsync(mainProcess, script)).toBe(1);
        shown = new URL(url).host;
      }
      await expect.poll(() => storingAsync(window)).toEqual([cookie, local, database, cache, file]);
      await requestAsync(window, "pages.clearSite", database ?? null);
      expect(await storingAsync(window)).toEqual([cookie, local, cache, file]);

      await mainProcess.restartAsync();

      expect(await storingAsync(await openAsync())).toEqual([cookie, local, cache, file]);
      expect(mainProcess.diagnostics).toEqual([]);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("the page that reads what sites store lives until the question is answered, however often the main process collects its garbage", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const origins = Array.from({ length: 40 }, (_, index) => `http://site${index}.localhost`);
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
    await CommandSearchFixture.searchAsync(window, "Open the page");
    await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
    await window.keyboard.press("Enter");
    await expect(view(window, 1)).toHaveAttribute("data-view", /./);

    await mainProcess.application.evaluate(() => {
      process.getBuiltinModule("node:v8").setFlagsFromString("--expose-gc");
      const collect: unknown = process.getBuiltinModule("node:vm").runInNewContext("gc");
      if (typeof collect !== "function")
        throw new Error("The main process can't collect its garbage on demand.");
      Reflect.set(globalThis, "isCollecting", true);
      const turn = (): void => {
        collect();
        if (Reflect.get(globalThis, "isCollecting") === true)
          setImmediate(turn);
      };
      turn();
    });
    const answer = await requestAsync(window, "pages.storing", origins);
    await mainProcess.application.evaluate(() => Reflect.set(globalThis, "isCollecting", false));

    expect(answer).toEqual([]);
    expect(mainProcess.diagnostics).toEqual([]);
  });

  test("a partitioned cookie a site set inside another site's page counts as stored for that site, and clearing the site's data removes it", async ({ mainProcess }) => {
    const server = await startServerAsync();
    const [top, framed] = ["top", "framed"].map(t => `http://${t}.localhost:${portOf(server)}`);
    const origins = [top ?? String.empty, framed ?? String.empty];
    const script = `new Promise((done, fail) => { const frame = document.createElement("iframe"); frame.onload = () => done(1); frame.onerror = () => fail(new Error("no frame")); frame.src = "${framed ?? String.empty}/partitioned"; document.body.append(frame); })`;
    try {
      const window = mainProcess.window;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", origins);
      const url = `${top ?? String.empty}/links`;
      expect(await requestAsync(window, "pages.navigate", { view: 0, url })).toEqual({ kind: "Started", origin: null });
      await expect.poll(() => readFirstViewAddressAsync(mainProcess)).toEqual({ address: url, isLoading: false });
      expect(await readFirstViewAsync(mainProcess, script)).toBe(1);

      await expect.poll(() => requestAsync(window, "pages.storing", origins)).toEqual([framed]);
      await requestAsync(window, "pages.clearSite", framed ?? null);
      expect(await requestAsync(window, "pages.storing", origins)).toEqual([]);
      expect(mainProcess.diagnostics).toEqual([]);
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("an exempt site a first load is redirected to doesn't see Global Privacy Control, and the page shown after it does", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await using server = await MarkedServerFixture.startAsync();
    const [first, second, exempt] = [server.originOf("a"), server.originOf("b"), server.originOf("c")];
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
    await CommandSearchFixture.searchAsync(window, "Open the page");
    await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
    await window.keyboard.press("Enter");
    await expect(view(window, 1)).toHaveAttribute("data-view", /./);
    await requestAsync(window, "pages.allow", [first, second, exempt]);
    await requestAsync(window, "pages.privacy", { globalPrivacyControl: true, exemptSites: ["c.localhost"] });
    const showAsync = async (path: string, address: string): Promise<unknown> => {
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${first}/marked-${path}` })).toEqual({ kind: "Started", origin: null });
      await expect.poll(() => readFirstViewAddressAsync(mainProcess)).toEqual({ address: `${address}/marked-page`, isLoading: false });
      return await readFirstViewAsync(mainProcess, "String(navigator.globalPrivacyControl)");
    };

    const seen = [await showAsync("moved?name=c", exempt), await showAsync("moved?name=b", second), await showAsync("moved?name=c", exempt), await showAsync("page", first)];

    expect(seen).toEqual(["undefined", "true", "undefined", "true"]);
  });

  test("a profile's script runs before a page's own scripts in the page, its frames of any site and their workers, runs once in each, is told the page's origin, hides its own names, and stays out of an exempt site with everything in it, also after a redirect or a change of the settings, while another page loads and after a navigation that shows no page", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await using server = await MarkedServerFixture.startAsync();
    const [first, second, exempt] = [server.originOf("a"), server.originOf("b"), server.originOf("c")];
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
    await CommandSearchFixture.searchAsync(window, "Open the page");
    await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
    await window.keyboard.press("Enter");
    await expect(view(window, 1)).toHaveAttribute("data-view", /./);
    await requestAsync(window, "pages.allow", [first, second, exempt]);
    await mainProcess.application.evaluate(({ webContents }) => {
      Reflect.set(globalThis, "renewedSessions", 0);
      for (const guest of webContents.getAllWebContents().filter(t => t.getType() === "webview"))
        guest.debugger.on("detach", () => Reflect.set(globalThis, "renewedSessions", Number(Reflect.get(globalThis, "renewedSessions")) + 1));
    });
    const script = "const hidden = (self.markedRuns ?? 0) + 1; self.markedRuns = hidden; self.markedPage = pageOrigin + hidden;";
    await requestAsync(window, "pages.privacy", { exemptSites: ["c.localhost"], script });
    const places = ["blobWorker", "nestedWorker", "otherFrame", "otherFrameWorker", "page", "sameFrame", "sameFrameWorker", "textFrame", "worker"];
    const added = ["nestedWorker", "otherFrame", "otherFrameWorker", "sameFrame", "sameFrameWorker", "worker"];
    const navigateAsync = async (url: string): Promise<void> => {
      server.clear();
      expect(await requestAsync(window, "pages.navigate", { view: 0, url })).toEqual({ kind: "Started", origin: null });
    };
    const frameWorker = "sameFrameWorker";
    const readAsync = async (names: readonly string[]): Promise<Record<string, string | undefined>> => {
      const findMissing = (): readonly string[] => names.filter(t => !server.places.has(t));
      const isMissed = await expect.poll(() => findMissing().length === 0 || server.places.has(`${frameWorker}Failed`)).toBe(true).then(() => false, () => findMissing().join() === frameWorker);
      if (isMissed) {
        test.setTimeout(test.info().timeout + 30_000);
        await startWorkerAgainAsync(mainProcess, server, frameWorker);
      }
      expect(server.places.get(`${frameWorker}Failed`)).toBeUndefined();
      await expect.poll(findMissing).toEqual([]);
      return Object.fromEntries(names.map(t => [t, server.places.get(t)]));
    };
    const showAsync = async (site: string, path: string = "page"): Promise<unknown> => {
      await navigateAsync(`${site}/marked-${path}`);
      return await readAsync(places);
    };
    const addAsync = async (names: readonly string[]): Promise<Record<string, string | undefined>> => {
      server.clear();
      await readLoadingViewAsync(mainProcess, `for (const address of ["/marked-frame?name=sameFrame", "${second}/marked-frame?name=otherFrame"]) document.body.append(Object.assign(document.createElement("iframe"), { src: address })); new Worker("/marked-worker?name=worker"); null`);
      return await readAsync(names);
    };
    const addAfterAsync = async (site: string, kind: string): Promise<unknown> => {
      await navigateAsync(`${site}/marked-${kind}`);
      await readAsync([kind]);
      await expect.poll(() => mainProcess.application.evaluate(({ webContents }) => webContents.getAllWebContents().some(t => t.getType() === "webview" && t.isLoading()))).toBe(false);
      server.clear();
      await readFirstViewAsync(mainProcess, "for (let index = 0; index < frames.length; index += 1) frames[index].postMessage(null, \"*\"); null");
      return { ...await readAsync(stayed), ...await addAsync(added) };
    };
    const stayed = ["otherFrameAgain", "sameFrameAgain"];
    const held = added.filter(t => t !== "sameFrame");
    const all = (names: readonly string[], value: string): Record<string, string> => Object.fromEntries(names.map(t => [t, value]));
    const without = " undefined undefined";

    expect(await showAsync(first, "moved?name=b")).toEqual(all(places, `${second}1 undefined undefined`));
    expect(await showAsync(first, "moved?name=c")).toEqual(all(places, without));
    expect(await showAsync(first, "moved?name=b&last=a")).toEqual(all(places, `${first}1 undefined undefined`));
    expect(await showAsync(first)).toEqual(all(places, `${first}1 undefined undefined`));
    expect(await addAfterAsync(exempt, "file")).toEqual(all([...added, ...stayed], `${first}1 undefined undefined`));
    await navigateAsync(`${exempt}/marked-held`);
    await readAsync(["held"]);
    expect(await addAsync(added)).toMatchObject(all(held, `${first}1 undefined undefined`));
    expect(await showAsync(exempt)).toEqual(all(places, without));
    expect(await addAfterAsync(first, "empty")).toEqual(all([...added, ...stayed], without));
    expect(await showAsync(second)).toEqual(all(places, `${second}1 undefined undefined`));
    await requestAsync(window, "pages.privacy", { exemptSites: ["b.localhost"], script });
    expect(await showAsync(second)).toEqual(all(places, without));
    await navigateAsync(`${first}/marked-held`);
    await readAsync(["held"]);
    await requestAsync(window, "pages.privacy", { exemptSites: ["a.localhost"], script });
    expect(await showAsync(first)).toEqual(all(places, without));
    await requestAsync(window, "pages.privacy", { script });
    expect(await showAsync(first)).toEqual(all(places, `${first}1 undefined undefined`));
    await requestAsync(window, "pages.privacy", { script: script.replace("pageOrigin +", "\"new \" + pageOrigin +") });
    expect(await showAsync(first)).toEqual(all(places, `new ${first}1 undefined undefined`));
    await navigateAsync(`${first}/marked-paused`);
    await readAsync(["paused"]);
    await requestAsync(window, "pages.privacy", { exemptSites: ["a.localhost"], script });
    server.release("a");
    expect(await readAsync(places)).toEqual(all(places, `new ${first}1 undefined undefined`));
    expect(await showAsync(first)).toEqual(all(places, without));
    expect(await mainProcess.application.evaluate(() => Reflect.get(globalThis, "renewedSessions") as number)).toBe(0);
  });

  test("a frame's worker that never ran is told from one a policy forbids, a filter refuses, nothing answers or the debugger holds, and only that one is started again", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const name = "sameFrameWorker";
    await using server = await MarkedServerFixture.startAsync();
    const [first, second] = [server.originOf("a"), server.originOf("b")];
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
    await CommandSearchFixture.searchAsync(window, "Open the page");
    await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
    await window.keyboard.press("Enter");
    await expect(view(window, 1)).toHaveAttribute("data-view", /./);
    await requestAsync(window, "pages.allow", [first, second]);
    await requestAsync(window, "pages.privacy", { script: "self.markedPage = pageOrigin;" });
    const showAsync = async (way: "skipped" | "forbidden" | "unanswered"): Promise<void> => {
      server.startFrameWorkers(way);
      server.clear();
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${first}/marked-page` })).toEqual({ kind: "Started", origin: null });
      await expect.poll(() => ["blobWorker", "nestedWorker", "sameFrame", "worker"].filter(t => !server.places.has(t))).toEqual([]);
    };
    const readAsync = (): Promise<readonly string[]> => readWorkerTracesAsync(mainProcess, server, name);

    await showAsync("skipped");
    await startWorkerAgainAsync(mainProcess, server, name);
    await expect.poll(() => server.places.get(name)).toBe(`${first} undefined undefined`);
    expect(await readAsync()).toEqual(["target"]);

    await showAsync("skipped");
    const older = server.workerAddressOf(name);
    server.clear();
    await readLoadingViewAsync(mainProcess, "document.body.append(Object.assign(document.createElement(\"iframe\"), { src: \"/marked-frame?name=sameFrame\" })); null");
    await expect.poll(() => server.places.has("sameFrame")).toBe(true);
    await startWorkerAgainAsync(mainProcess, server, name);
    await expect.poll(() => server.places.get(name)).toBe(`${first} undefined undefined`);
    expect(await readWorkerAddressesAsync(mainProcess)).toContain(server.workerAddressOf(name));
    expect(await readWorkerAddressesAsync(mainProcess)).not.toContain(older);

    await requestAsync(window, "pages.privacy", { exemptSites: ["a.localhost"], script: "self.markedPage = pageOrigin;" });
    await showAsync("skipped");
    await startWorkerAsync(mainProcess, server, name);
    await expect.poll(() => server.places.get(name)).toBe(" undefined undefined");
    expect(await readAsync()).toEqual(["target"]);
    await requestAsync(window, "pages.privacy", { script: "self.markedPage = pageOrigin;" });

    await showAsync("forbidden");
    await startWorkerAsync(mainProcess, server, name);
    await expect.poll(readAsync).toEqual([expect.stringMatching(/^(error|worker-src)$/)]);
    await expect(startWorkerAgainAsync(mainProcess, server, name)).rejects.toThrow();

    await requestAsync(window, "pages.filter", { blocked: [`/marked-worker?name=${name}`], isFiltered: true });
    await showAsync("skipped");
    await startWorkerAsync(mainProcess, server, name);
    await expect.poll(readAsync).toEqual(expect.arrayContaining(["error"]));
    await expect(startWorkerAgainAsync(mainProcess, server, name)).rejects.toThrow();
    await requestAsync(window, "pages.filter", { blocked: [], isFiltered: false });

    await showAsync("unanswered");
    expect(await readAsync()).toEqual([]);
    await startWorkerAsync(mainProcess, server, name);
    await expect.poll(readAsync).toEqual(["target"]);
    await expect(startWorkerAgainAsync(mainProcess, server, name)).rejects.toThrow();
    expect(server.places.has(name)).toBe(false);

    await mainProcess.application.evaluate(({ webContents }, held) => {
      const kept: (() => Promise<unknown>)[] = [];
      Reflect.set(globalThis, "keptWorkers", kept);
      for (const guest of webContents.getAllWebContents().filter(t => t.getType() === "webview")) {
        const target = guest.debugger;
        const sessions = new Set<string>();
        target.on("message", (_event, method, params) => {
          if (method === "Target.attachedToTarget" && params.targetInfo.url.includes(held))
            sessions.add(params.sessionId);
        });
        const send = target.sendCommand.bind(target);
        target.sendCommand = async (method, params, session) => {
          await Promise.resolve();
          if (method !== "Runtime.runIfWaitingForDebugger" || !sessions.has(session ?? ""))
            return await send(method, params, session);
          kept.push(() => send(method, params, session));
          return {};
        };
      }
    }, name);
    await showAsync("skipped");
    await startWorkerAsync(mainProcess, server, name);
    await expect.poll(() => mainProcess.application.evaluate(() => (Reflect.get(globalThis, "keptWorkers") as unknown[]).length)).toBe(1);
    expect(await readWorkerAddressesAsync(mainProcess)).toContain(server.workerAddressOf(name));
    await expect(startWorkerAgainAsync(mainProcess, server, name)).rejects.toThrow();
    expect(server.places.has(name)).toBe(false);
    await mainProcess.application.evaluate(async () => {
      for (const letGo of Reflect.get(globalThis, "keptWorkers") as (() => Promise<unknown>)[])
        await letGo();
    });
    await expect.poll(() => server.places.get(name)).toBe(`${first} undefined undefined`);
  });

  test("a module's filter is told the page and the document each request belongs to from a page's first request on, while the view goes from one site to another", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const origins = [`http://${host}:${portOf(server)}`, `http://localhost:${portOf(server)}`];
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", origins);
      await requestAsync(window, "pages.filter", { blocked: [], isFiltered: true });

      for (let round = 0; round < 10; round += 1)
        for (const origin of origins) {
          const url = `${origin}/filtered?${round}`;
          expect(await requestAsync(window, "pages.navigate", { view: 0, url })).toEqual({ kind: "Started", origin: null });
          await expect.poll(() => readFirstViewAddressAsync(mainProcess)).toEqual({ address: url, isLoading: false });
          const judged = await requestAsync(window, "pages.filtered", null);
          expect(judged).toEqual(expect.arrayContaining([`Script ${origin}/ads/unwanted.js ${origin} ${origin}`, `Script ${origin}/wanted.js ${origin} ${origin}`, `SubFrame ${origin}/filtered-frame ${origin} ${origin}`]));
          expect(judged).toHaveLength(3);
        }

      const [first = String.empty] = origins;
      await readFirstViewAsync(mainProcess, "history.back(); null");
      await expect.poll(() => readFirstViewAddressAsync(mainProcess)).toEqual({ address: `${first}/filtered?9`, isLoading: false });
      const restored = await requestAsync(window, "pages.filtered", null);
      expect(restored).toEqual(expect.arrayContaining([`Script ${first}/ads/unwanted.js ${first} ${first}`, `Script ${first}/wanted.js ${first} ${first}`]));

      for (let round = 0; round < 3; round += 1)
        for (const [index, origin] of origins.entries()) {
          const url = `${origin}/film.mp4`;
          expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origins.at(index - 1) ?? String.empty}/filtered?film-${round}` })).toEqual({ kind: "Started", origin: null });
          await expect.poll(() => readFirstViewAddressAsync(mainProcess)).toEqual({ address: `${origins.at(index - 1) ?? String.empty}/filtered?film-${round}`, isLoading: false });
          await requestAsync(window, "pages.filtered", null);
          expect(await requestAsync(window, "pages.navigate", { view: 0, url })).toEqual({ kind: "Started", origin: null });
          await expect.poll(() => readFirstViewAddressAsync(mainProcess)).toEqual({ address: url, isLoading: false });
          expect([...new Set(await requestAsync(window, "pages.filtered", null) as string[])]).toEqual([`Media ${url} ${origin} ${origin}`]);
        }
    }
    finally {
      await stopServerAsync(server);
    }
  });

  test("a module's filter is told the document each request of a frame belongs to from that document's first request on, while the frame goes from one site to another", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const server = await startServerAsync();
    try {
      const origins = [`http://${host}:${portOf(server)}`, `http://localhost:${portOf(server)}`];
      const [origin = String.empty] = origins;
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(view(window, 1)).toHaveAttribute("data-view", /./);
      await requestAsync(window, "pages.allow", origins);
      await requestAsync(window, "pages.filter", { blocked: [], isFiltered: true });
      expect(await requestAsync(window, "pages.navigate", { view: 0, url: `${origin}/filtered?frames` })).toEqual({ kind: "Started", origin: null });
      await expect.poll(() => readFirstViewAddressAsync(mainProcess)).toEqual({ address: `${origin}/filtered?frames`, isLoading: false });
      await requestAsync(window, "pages.filtered", null);

      for (let round = 0; round < 10; round += 1)
        for (const [index, shown] of origins.entries()) {
          const name = `${round}-${index}`;
          await readFirstViewAsync(mainProcess, `document.querySelector("iframe").src = ${JSON.stringify(`${shown}/moving-frame?${name}`)}; null`);
          const judged: unknown[] = [];
          await expect.poll(async () => {
            const more = await requestAsync(window, "pages.filtered", null);
            judged.push(...Array.isArray(more) ? more : []);
            return judged;
          }).toEqual([`SubFrame ${shown}/moving-frame?${name} ${origin} ${origin}`, `Script ${shown}/frame.js?${name} ${origin} ${shown}`]);
        }
    }
    finally {
      await stopServerAsync(server);
    }
  });

  for (const isLoading of [false, true])
    test(`a module's filter is still told the page and the document of their next requests after a link of the page or of its frame downloads a file or answers with no content, with the page ${isLoading ? "still loading" : "loaded"}`, async ({ mainProcess }) => {
      const window = mainProcess.window;
      const server = await startServerAsync();
      try {
        const origin = `http://${host}:${portOf(server)}`;
        const address = `${origin}/filtered?${isLoading ? "loading" : "kept"}`;
        await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
        await CommandSearchFixture.searchAsync(window, "Open the page");
        await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
        await window.keyboard.press("Enter");
        await expect(view(window, 1)).toHaveAttribute("data-view", /./);
        await requestAsync(window, "pages.allow", [origin]);
        await requestAsync(window, "pages.filter", { blocked: [], isFiltered: true });
        filterRequests.length = 0;
        expect(await requestAsync(window, "pages.navigate", { view: 0, url: address })).toEqual({ kind: "Started", origin: null });
        await expect.poll(() => readFirstViewAddressAsync(mainProcess)).toEqual({ address, isLoading });
        await expect.poll(() => [...filterRequests].sort()).toEqual(["/ads/unwanted.js", "/wanted.js"]);
        await expect.poll(() => readLoadingViewAsync(mainProcess, "frames[0]?.location.pathname")).toBe("/filtered-frame");

        for (const [index, source] of ["globalThis", "frames[0]"].entries())
          for (const path of ["sent-file", "no-content"]) {
            const load = `/${path}?${index}`;
            filterRequests.length = 0;
            await readLoadingViewAsync(mainProcess, `${source}.location.href = ${JSON.stringify(load)}; null`);
            await expect.poll(() => filterRequests).toEqual([load]);
            await expect.poll(() => readFirstViewAddressAsync(mainProcess)).toEqual({ address, isLoading });
            await requestAsync(window, "pages.filtered", null);
            const next = `${origin}/first?${path}-${index}`;
            await readLoadingViewAsync(mainProcess, `${source}.fetch(${JSON.stringify(next)}).then(() => null)`);
            expect(await requestAsync(window, "pages.filtered", null)).toEqual([`Xhr ${next} ${origin} ${origin}`]);
          }
      }
      finally {
        await stopServerAsync(server);
      }
    });
});
