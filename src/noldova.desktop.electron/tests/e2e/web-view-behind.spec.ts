/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { JSHandle, Locator } from "@playwright/test";

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";

import type { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";
import { TabDragFixture } from "./fixtures/tab-drag.fixture.ts";
import { WebViewSessionsFixture } from "./fixtures/web-view-sessions.fixture.ts";

const unprotected = /This system protects no secrets, so no web view's session is kept for the next start\./u;
const front = "document/pages.page/keeping";
const behind = "document/pages.page/behind";
const grabbing = `<!doctype html><title>Behind</title><input id="field" autofocus><script>
  globalThis.grabs = 0;
  const grab = () => { focus(); document.getElementById("field").focus(); grabs++; };
  grab();
  setInterval(grab, 20);
</script>`;
const asking = `<!doctype html><title>Asking</title><script>
  const box = new URLSearchParams(location.search).get("box");
  document.title = \`\${box} \${globalThis[box]("Go on?")}\`;
</script>`;

class BehindPage {
  private readonly mainProcess: MainProcessFixture;
  private readonly events: JSHandle<unknown[]>;
  public readonly sessions: WebViewSessionsFixture;
  public readonly asked: readonly string[];
  public readonly content: Locator;
  public readonly title: Locator;

  private constructor(mainProcess: MainProcessFixture, sessions: WebViewSessionsFixture, asked: readonly string[], events: JSHandle<unknown[]>) {
    this.mainProcess = mainProcess;
    this.events = events;
    this.sessions = sessions;
    this.asked = asked;
    this.content = mainProcess.window.locator(`[data-tab-content="${behind}"]`);
    this.title = this.content.locator("[data-fixture-content=pages-view-0]");
  }

  public static async startAsync(mainProcess: MainProcessFixture, html: string): Promise<BehindPage> {
    const asked: string[] = [];
    const sessions = await WebViewSessionsFixture.startAsync(mainProcess, (request, response) => {
      if (request.url?.split("?")[0] !== "/behind")
        return false;
      asked.push(request.url);
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(html);
      return true;
    });
    try {
      await sessions.showTwoPagesAsync();
      const events = await mainProcess.window.evaluateHandle(() => {
        const kept: unknown[] = [];
        globalThis.desktop?.onWebViewEvent(t => kept.push(t));
        return kept;
      });
      return new BehindPage(mainProcess, sessions, asked, events);
    }
    catch (error) {
      await sessions.stopAsync();
      throw error;
    }
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    this.mainProcess.acceptFailures(unprotected);
    await this.sessions.stopAsync();
  }

  public async openAsync(address: string = "/behind"): Promise<void> {
    const { window } = this.mainProcess;
    await window.evaluate(() => dispatchEvent(new Event("pages-open-behind")));
    await expect(this.title).toHaveAttribute("data-view", /./);
    await PageBridgeFixture.payloadAsync(window, "pages.allow", [this.sessions.origin]);
    await this.goAsync(address);
  }

  public async goAsync(address: string): Promise<void> {
    const view = await this.title.getAttribute("data-view") ?? String.empty;
    const url = `${this.sessions.origin}${address}`;
    expect(await PageBridgeFixture.evaluateAsync(this.mainProcess.window, (t, [id, target]) => t.navigateWebView("pages", id, target, false), [view, url] as const))
      .toMatchObject({ kind: "Started" });
  }

  public async readRefusedAsync(): Promise<readonly string[]> {
    const kept = (await this.events.jsonValue()).map(t => JsonReader.fromValue(t)).filter(t => t.readString("kind") === "RequestRefused");
    return kept.map(t => t.readObject("details")).map(t => `${t.readString("request")} ${t.readString("origin")}`);
  }

  public async enterFrontPageAsync(): Promise<void> {
    const { window } = this.mainProcess;
    const box = await TabDragFixture.boxOfAsync(window.locator(`[data-tab-content="${front}"] webview`).first());
    await window.mouse.click(box.x + 60, box.y + 18);
    await expect.poll(() => this.mainProcess.readKeyboardFrameAsync()).toBe(`${this.sessions.origin}/second`);
  }

  public readAsync(code: string): Promise<unknown> {
    return this.readPageAsync("/behind", code);
  }

  public async keepFrontAsync(): Promise<void> {
    await this.readFrontAsync("globalThis.isKept = true");
  }

  public async isFrontKeptAsync(): Promise<boolean> {
    return await this.readFrontAsync("globalThis.isKept === true") === true;
  }

  public showAsync(): Promise<void> {
    return TabDragFixture.tab(this.mainProcess.window, behind).click();
  }

  private readFrontAsync(code: string): Promise<unknown> {
    return this.readPageAsync("/second", code);
  }

  private readPageAsync(address: string, code: string): Promise<unknown> {
    return this.mainProcess.application.evaluate(async ({ webContents }, [end, script]) =>
      await webContents.getAllWebContents().find(t => t.getURL().endsWith(end))?.executeJavaScript(script) as unknown, [address, code] as const);
  }
}

test("a web page made behind another tab loads there out of sight, and shows without another load", async ({ mainProcess }) => {
  await using page = await BehindPage.startAsync(mainProcess, grabbing);
  await page.openAsync();
  await expect(page.title).toHaveText("Behind");
  await page.readAsync("globalThis.isKept = true");
  const places = [await TabDragFixture.boxOfAsync(page.content), await TabDragFixture.boxOfAsync(mainProcess.window.locator(`[data-tab-content="${front}"]`))];
  const looks = await page.content.evaluate(t => [getComputedStyle(t).visibility, t.matches("[inert]")]);

  await page.showAsync();
  await expect(page.content.locator("webview").first()).toBeVisible();

  expect(places[0]).toEqual(places[1]);
  expect(looks).toEqual(["hidden", true]);
  expect(await page.readAsync("globalThis.isKept")).toBe(true);
  expect(page.asked).toEqual(["/behind"]);
  await mainProcess.checkpointAsync("web-view-behind");
});

test("a maximized dock keeps the web page in front as it is, and a page asked for behind it loads meanwhile at its full size; both show without another load", async ({ mainProcess }) => {
  const { window } = mainProcess;
  await using page = await BehindPage.startAsync(mainProcess, grabbing);
  const shown = window.locator(`[data-tab-content="${front}"]`);
  const place = await TabDragFixture.boxOfAsync(shown);
  await page.keepFrontAsync();
  await window.getByRole("button", { name: "Maximize the left dock", exact: true }).click();
  const restore = window.getByRole("button", { name: "Restore the left dock's size", exact: true });
  await expect(restore).toBeVisible();

  await page.openAsync();
  await expect(page.title).toHaveText("Behind");
  await page.readAsync("globalThis.isKept = true");
  const places = [await TabDragFixture.boxOfAsync(shown), await TabDragFixture.boxOfAsync(page.content)];
  const looks = await Promise.all([shown, page.content].map(t => t.evaluate(u => getComputedStyle(u).visibility)));
  await expect(restore).toBeVisible();
  await mainProcess.checkpointAsync("web-view-behind-maximized-dock");
  await restore.click();
  await expect(shown.locator("webview").first()).toBeVisible();

  expect(places).toEqual([place, place]);
  expect(looks).toEqual(["hidden", "hidden"]);
  expect(await page.isFrontKeptAsync()).toBe(true);
  await page.showAsync();
  await expect(page.content.locator("webview").first()).toBeVisible();
  expect(await page.readAsync("globalThis.isKept")).toBe(true);
  expect(page.asked).toEqual(["/behind"]);
});

for (const place of ["the page in front", "the app's own field"]) {
  test(`${place} keeps the keyboard and every key while a page that keeps asking for the focus is made and loads behind it`, async ({ mainProcess }) => {
    const { window } = mainProcess;
    await using page = await BehindPage.startAsync(mainProcess, grabbing);
    const inPage = `${page.sessions.origin}/second`;
    const address = window.locator(`[data-tab-content="${front}"] [data-fixture-content=pages-address]`);
    await page.enterFrontPageAsync();
    if (place !== "the page in front") {
      await address.click();
      await expect.poll(() => mainProcess.readKeyboardFrameAsync()).not.toBe(inPage);
    }
    const owner = await mainProcess.readKeyboardFrameAsync();

    await Promise.all([window.keyboard.type("typed while the page is made and loads", { delay: 30 }), page.openAsync()]);
    await expect(page.title).toHaveText("Behind");
    await expect.poll(async () => Number(await page.readAsync("globalThis.grabs"))).toBeGreaterThan(5);
    await window.keyboard.type(", and after it", { delay: 30 });

    const texts = async (): Promise<readonly string[]> => [(await page.sessions.readStateAsync()).text, await address.inputValue()];
    const typed = "typed while the page is made and loads, and after it";
    await expect.poll(texts).toEqual(place === "the page in front" ? [typed, String.empty] : [String.empty, typed]);
    expect(await mainProcess.readKeyboardFrameAsync()).toBe(owner);
    expect(await page.readAsync("document.getElementById(\"field\").value")).toBe(String.empty);
  });
}

test("a page made behind another tab gets no for its alert, confirm and prompt at once, while the person types in the page in front", async ({ mainProcess }) => {
  const { window } = mainProcess;
  await using page = await BehindPage.startAsync(mainProcess, asking);
  await page.enterFrontPageAsync();

  let typed = String.empty;
  for (const [index, [box, answer]] of Object.entries({ alert: "undefined", confirm: "false", prompt: "null" }).entries()) {
    const address = `/behind?box=${box}`;
    const text = `typed while the page asks by ${box}, `;
    await Promise.all([window.keyboard.type(text, { delay: 30 }), index === 0 ? page.openAsync(address) : page.goAsync(address)]);
    typed += text;
    await expect(page.title).toHaveText(`${box} ${answer}`);
    await expect.poll(() => page.readRefusedAsync()).toEqual(new Array<string>(index + 1).fill(`box ${page.sessions.origin}`));
  }
  await expect.poll(async () => (await page.sessions.readStateAsync()).text).toBe(typed);
  await page.showAsync();
  await expect(page.content.locator("webview").first()).toBeVisible();

  await expect(window.locator(".nol-page-box-cover")).toHaveCount(0);
});
