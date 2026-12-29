/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IncomingMessage, ServerResponse } from "node:http";

import "@noldova/context.core";
import { type ElectronApplication, expect, type Locator } from "@playwright/test";
import type { OnCompletedListenerDetails } from "electron";

import { CommandSearchFixture } from "./command-search.fixture.ts";
import type { MainProcessFixture } from "./main-process.fixture.ts";
import { PageBridgeFixture } from "./page-bridge.fixture.ts";
import { WebViewSessionsFixture } from "./web-view-sessions.fixture.ts";

export class WebViewReopenedFixture implements AsyncDisposable {
  private static readonly PAGE: string = "/second";

  private readonly mainProcess: MainProcessFixture;
  private readonly held: (() => void)[] = [];
  private isHolding: boolean = false;
  private running: WebViewSessionsFixture | null = null;

  private constructor(mainProcess: MainProcessFixture) {
    this.mainProcess = mainProcess;
  }

  public static async openAsync(mainProcess: MainProcessFixture): Promise<WebViewReopenedFixture> {
    const reopened = new WebViewReopenedFixture(mainProcess);
    await mainProcess.prepareStartsAsync(WebViewReopenedFixture.watchAsync);
    reopened.running = await WebViewSessionsFixture.startAsync(mainProcess, (request, response) => reopened.hold(request, response));
    return reopened;
  }

  public get view(): Locator {
    return this.mainProcess.window.locator("nol-pages-page").filter({ has: this.mainProcess.window.locator("[data-fixture-content=pages-page-copy]") })
      .locator("[data-fixture-content=pages-view-0]");
  }

  public get before(): string {
    return `${this.sessions.otherOrigin}/first`;
  }

  public get shown(): string {
    return `${this.sessions.origin}${WebViewReopenedFixture.PAGE}`;
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    await this.sessions.stopAsync();
  }

  public async reopenAsync(): Promise<void> {
    const window = this.mainProcess.window;
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
    await CommandSearchFixture.searchAsync(window, "Open the keeping page");
    await window.keyboard.press("Enter");
    await this.sessions.waitForViewsAsync();
    await this.sessions.typeAsync(this.before);
    await expect(this.sessions.title).toHaveText("First");
    await this.sessions.typeAsync(this.shown);
    await expect(this.sessions.title).toHaveText("Second");
    await window.getByRole("tab", { name: "Keeping page" }).click({ button: "middle" });
    await expect(this.sessions.title).toHaveCount(0);

    this.isHolding = true;
    await CommandSearchFixture.searchAsync(window, "Copy the keeping page");
    await window.keyboard.press("Enter");
    await expect(this.view).toHaveAttribute("data-view", /./);
    await PageBridgeFixture.payloadAsync(window, "pages.allow", [this.sessions.origin, this.sessions.otherOrigin]);
    await PageBridgeFixture.evaluateAsync(window, (bridge, [id, url]) => bridge.navigateWebView("pages", id, url, true), [await this.readIdAsync(), this.before] as const);
    await expect.poll(() => this.held.length).toBe(1);
  }

  public async goBackAsItAnswersAsync(): Promise<unknown> {
    const { application } = this.mainProcess;
    await application.evaluate((_electron, url) => Reflect.set(globalThis, "answer of", url), this.shown);
    const going = this.actAsync("Back");
    await expect.poll(() => application.evaluate(() => Reflect.get(globalThis, "held lookups") as unknown)).toBe(1);
    this.isHolding = false;
    for (const answer of this.held.splice(0))
      answer();
    return await going;
  }

  public async actAsync(action: "Back" | "Forward"): Promise<unknown> {
    return PageBridgeFixture.evaluateAsync(this.mainProcess.window, (bridge, [id, name]) => bridge.actOnWebView("pages", id, name), [await this.readIdAsync(), action] as const);
  }

  private static watchAsync(this: void, application: ElectronApplication): Promise<void> {
    return application.evaluate(({ session }) => {
      const openSession = session.fromPartition.bind(session);
      const known = new WeakSet<object>();
      const answered = Promise.withResolvers<void>();
      session.fromPartition = (partition, options) => {
        const profile = openSession(partition, options);
        if (known.has(profile))
          return profile;
        known.add(profile);
        const lookUpAsync = profile.resolveHost.bind(profile);
        profile.resolveHost = async (host, how) => {
          if (Reflect.has(globalThis, "answer of")) {
            Reflect.set(globalThis, "held lookups", Number(Reflect.get(globalThis, "held lookups") ?? 0) + 1);
            await answered.promise;
          }
          return lookUpAsync(host, how);
        };
        const requests = profile.webRequest;
        const onCompleted = requests.onCompleted.bind(requests);
        Reflect.set(requests, "onCompleted", (listener: (details: OnCompletedListenerDetails) => void) =>
          onCompleted(details => {
            listener(details);
            if (details.url === Reflect.get(globalThis, "answer of"))
              answered.resolve();
          }));
        return profile;
      };
    });
  }

  private get sessions(): WebViewSessionsFixture {
    if (Object.isNull(this.running))
      throw new Error("The sites aren't served yet.");
    return this.running;
  }

  private async readIdAsync(): Promise<string> {
    return await this.view.getAttribute("data-view") ?? String.empty;
  }

  private hold(request: IncomingMessage, response: ServerResponse): boolean {
    if (!this.isHolding || request.url !== WebViewReopenedFixture.PAGE)
      return false;
    this.held.push(() => {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end("<!doctype html><title>Second</title>");
    });
    return true;
  }
}
