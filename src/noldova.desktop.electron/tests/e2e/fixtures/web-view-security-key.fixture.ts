/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type JSHandle, expect } from "@playwright/test";

import { HeardKeyEvent } from "./heard-key-event.ts";
import type { MainProcessFixture } from "./main-process.fixture.ts";
import { PageBridgeFixture } from "./page-bridge.fixture.ts";
import { WebViewPrintFixture } from "./web-view-print.fixture.ts";

export class WebViewSecurityKeyFixture {
  private static readonly ASK: string = "{ challenge: new Uint8Array(32), timeout: 600000 }";
  private static readonly READY: string = `(() => {
    let isHeard = false;
    addEventListener("ready", () => { isHeard = true; }, { once: true });
    dispatchEvent(new Event("ready"));
    return [document.readyState, location.pathname, isHeard].join(" ");
  })()`;
  private static readonly POP_UP_LINE: RegExp = /^main: \S+ Web view \d+ opened a pop-up for a page's popup request on the person's press$/;

  private readonly mainProcess: MainProcessFixture;
  private readonly pages: WebViewPrintFixture;
  private readonly heard: JSHandle<string[]>;
  private last: HeardKeyEvent | null = null;
  public readonly origin: string;
  public readonly frameOrigin: string;

  private constructor(mainProcess: MainProcessFixture, pages: WebViewPrintFixture, heard: JSHandle<string[]>) {
    this.mainProcess = mainProcess;
    this.pages = pages;
    this.heard = heard;
    this.origin = pages.otherOrigin;
    this.frameOrigin = pages.otherOrigin.replace("localhost", "keys.localhost");
  }

  public static async openAsync(mainProcess: MainProcessFixture): Promise<WebViewSecurityKeyFixture> {
    const pages = await WebViewPrintFixture.openAsync(mainProcess);
    const heard = await mainProcess.window.evaluateHandle(() => {
      const kept: string[] = [];
      globalThis.desktop?.onWebViewEvent(event => {
        const read = (name: string): unknown => Reflect.get(Object(event), name);
        if (String(read("kind")).startsWith("SecurityKey"))
          kept.push(JSON.stringify({ view: read("view"), kind: read("kind"), details: read("details") }));
      });
      return kept;
    });
    const keys = new WebViewSecurityKeyFixture(mainProcess, pages, heard);
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.allow", [keys.origin, keys.frameOrigin]);
    await keys.showAsync("/plain");
    await keys.plugInAsync();
    return keys;
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    await this.heard.dispose();
    await this.pages[Symbol.asyncDispose]();
  }

  public showAsync(path: string): Promise<void> {
    return this.pages.loadAsync(path, "complete", this.origin);
  }

  public readAsync(script: string, frame: string | null = null): Promise<unknown> {
    return this.pages.readAsync(script, frame);
  }

  public async askAsync(options: string = WebViewSecurityKeyFixture.ASK, frame: string | null = null, rest: string = String.empty): Promise<void> {
    await this.pages.readAsync(WebViewSecurityKeyFixture.formatAsk(options, rest), frame);
  }

  public async askInPopUpAsync(): Promise<void> {
    await this.readPopUpAsync(WebViewSecurityKeyFixture.formatAsk(WebViewSecurityKeyFixture.ASK, String.empty)
      .replace("answer = \"key\"", "answer = [\"key\", new TextDecoder().decode(t.response.userHandle)].join(\" of \")").replace("then(() =>", "then(t =>"));
  }

  public async expectAnswerAsync(expected: string, frame: string | null = null): Promise<void> {
    await expect.poll(() => this.pages.readAsync("globalThis.answer", frame)).toBe(expected);
  }

  public async addFrameAsync(): Promise<string> {
    const address = `${this.frameOrigin}/plain`;
    await this.pages.readAsync(`new Promise(resolve => {
      const frame = document.createElement("iframe");
      frame.allow = "publickey-credentials-get";
      frame.src = ${JSON.stringify(address)};
      frame.onload = () => resolve(true);
      document.body.append(frame);
    })`);
    return address;
  }

  public pressAsync(): Promise<void> {
    return this.pages.pressAsync(20, 20);
  }

  public controlAsync(isControlled: boolean): Promise<void> {
    return this.pages.controlAsync(isControlled);
  }

  public async saveAccountAsync(name: string): Promise<void> {
    expect(await this.pages.readAsync(WebViewSecurityKeyFixture.formatSave(name))).toBe(true);
  }

  public async saveAccountInPopUpAsync(name: string): Promise<void> {
    expect(await this.readPopUpAsync(WebViewSecurityKeyFixture.formatSave(name))).toBe(true);
  }

  public async answerPopUpBoxesAsync(button: string): Promise<void> {
    await this.mainProcess.application.evaluate(({ BrowserWindow, dialog }, wanted) => {
      const asked = globalThis.desktopAskedBoxes ?? [];
      globalThis.desktopAskedBoxes = asked;
      dialog.showMessageBox = (first: unknown, second?: Electron.MessageBoxOptions) => {
        const isOnPopUp = first instanceof BrowserWindow && first.getParentWindow() !== null;
        asked.push(`${second?.message ?? ""} ${isOnPopUp ? "pop-up" : "window"}`);
        return Promise.resolve({ response: second?.buttons?.findIndex(t => t === wanted || second.detail?.split("\n").includes(`${t}: ${wanted}`) === true) ?? -1, checkboxChecked: false });
      };
    }, button);
  }

  public readPopUpBoxesAsync(): Promise<readonly string[]> {
    return this.mainProcess.application.evaluate(() => globalThis.desktopAskedBoxes ?? []);
  }

  public async plugInAsync(isTouched: boolean = false, isPopUp: boolean = false): Promise<void> {
    await this.mainProcess.application.evaluate(async ({ BrowserWindow, webContents }, [touches, wantsPopUp]) => {
      const contents = wantsPopUp ? BrowserWindow.getAllWindows().find(t => t.getParentWindow() !== null)?.webContents
        : webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[0];
      await contents?.debugger.sendCommand("WebAuthn.disable");
      await contents?.debugger.sendCommand("WebAuthn.enable");
      await contents?.debugger.sendCommand("WebAuthn.addVirtualAuthenticator", {
        options: { protocol: "ctap2", transport: "usb", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: touches }
      });
    }, [isTouched, isPopUp] as const);
  }

  public unplugAsync(): Promise<void> {
    return this.sendAsync("WebAuthn.disable");
  }

  public touchAsync(): Promise<void> {
    return this.sendAsync("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "usb", automaticPresenceSimulation: true } });
  }

  public async keepFunctionAsync(frame: string | null): Promise<void> {
    await this.pages.readAsync("globalThis.kept = navigator.credentials.get.bind(navigator.credentials); true", frame);
  }

  public async askKeptAsync(frame: string | null): Promise<void> {
    await this.pages.readAsync(WebViewSecurityKeyFixture.formatAsk(WebViewSecurityKeyFixture.ASK, String.empty).replace("navigator.credentials.get(", "kept("), frame);
  }

  public async openPopUpAsync(address: string): Promise<void> {
    await this.pressAsync();
    expect(await this.mainProcess.application.evaluate(async ({ webContents }, url) => {
      const [guest] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      return await guest?.mainFrame.executeJavaScript(`globalThis.popUp = window.open(${JSON.stringify(url)}, "keys", "popup,width=420,height=300"); popUp !== null`, true) as unknown;
    }, address)).toBe(true);
    await expect.poll(() => this.mainProcess.application.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().find(t => t.getParentWindow() !== null)?.webContents.isLoadingMainFrame())).toBe(false);
    await expect.poll(() => this.readPopUpAsync(WebViewSecurityKeyFixture.READY)).toBe(`complete ${address === String.empty ? "blank" : address} true`);
  }

  public readPopUpAsync(script: string): Promise<unknown> {
    return this.mainProcess.application.evaluate(async ({ BrowserWindow }, code) =>
      await BrowserWindow.getAllWindows().find(t => t.getParentWindow() !== null)?.webContents.mainFrame.executeJavaScript(code) as unknown, script);
  }

  public async closePopUpAsync(): Promise<void> {
    await this.pages.readAsync("popUp.close(); true");
    expect(this.mainProcess.acceptFailures(WebViewSecurityKeyFixture.POP_UP_LINE)).toHaveLength(1);
  }

  public async answerAsync(name: string | null = null): Promise<void> {
    const last = this.last;
    if (Object.isNull(last))
      throw new Error("No request was heard.");
    expect(await PageBridgeFixture.evaluateAsync(this.mainProcess.window, (bridge, [view, id, account]) => bridge.answerWebViewSecurityKey("pages", view, id, account),
      [last.view, last.id, Object.isNull(name) ? null : last.findAccount(name)] as const)).toBe(true);
  }

  public async expectHeardAsync(...expected: readonly string[]): Promise<void> {
    await expect.poll(async () => (await this.readHeardAsync()).map(t => t.text)).toEqual(expected);
    this.last = (await this.readHeardAsync()).at(-1) ?? null;
    await this.heard.evaluate((kept, count) => void kept.splice(0, count), expected.length);
  }

  public async readLastAsync(): Promise<string | null> {
    return (await this.readHeardAsync()).at(-1)?.text ?? null;
  }

  public async answerLastAsync(name: string): Promise<void> {
    this.last = (await this.readHeardAsync()).at(-1) ?? null;
    await this.answerAsync(name);
  }

  private async sendAsync(method: string, params: object = {}): Promise<void> {
    await this.mainProcess.application.evaluate(async ({ webContents }, [name, values]) => {
      const [guest] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      await guest?.debugger.sendCommand(name, values);
    }, [method, params] as const);
  }

  private async readHeardAsync(): Promise<readonly HeardKeyEvent[]> {
    return (await this.heard.jsonValue()).map(t => new HeardKeyEvent(t));
  }

  private static formatSave(name: string): string {
    return `navigator.credentials.create({ publicKey: {
      challenge: new Uint8Array(32), rp: { name: "Garden" }, user: { id: new TextEncoder().encode("${name}"), name: "${name}", displayName: "${name}" },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }], authenticatorSelection: { residentKey: "required", userVerification: "discouraged" }
    } }).then(t => t instanceof PublicKeyCredential, error => error.name)`;
  }

  private static formatAsk(options: string, rest: string): string {
    return `globalThis.end = new AbortController();
      globalThis.answer = "waits";
      navigator.credentials.get({ publicKey: ${options}, signal: end.signal${rest} }).then(() => { answer = "key"; }, error => { answer = error.name; });
      true;`;
  }
}
