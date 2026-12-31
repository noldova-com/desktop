/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Locator, Page } from "@playwright/test";

import "@noldova/context.core";

import { CommandSearchFixture } from "./fixtures/command-search.fixture.ts";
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
const asking = "<!doctype html><title>Asking</title><script>alert(\"Welcome\"); document.title = \"Answered\";</script>";

class BehindPage {
  private readonly mainProcess: MainProcessFixture;
  private readonly view: string;
  public readonly sessions: WebViewSessionsFixture;
  public readonly asked: readonly string[];
  public readonly content: Locator;
  public readonly title: Locator;

  private constructor(mainProcess: MainProcessFixture, sessions: WebViewSessionsFixture, asked: readonly string[], view: string) {
    this.mainProcess = mainProcess;
    this.sessions = sessions;
    this.asked = asked;
    this.view = view;
    this.content = BehindPage.contentOf(mainProcess.window);
    this.title = this.content.locator("[data-fixture-content=pages-view-0]");
  }

  public static async openAsync(mainProcess: MainProcessFixture, html: string): Promise<BehindPage> {
    const { window } = mainProcess;
    const asked: string[] = [];
    const sessions = await WebViewSessionsFixture.startAsync(mainProcess, (request, response) => {
      if (request.url !== "/behind")
        return false;
      asked.push(request.url);
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(html);
      return true;
    });
    await sessions.showTwoPagesAsync();
    await CommandSearchFixture.searchAsync(window, "Open the page behind");
    await window.keyboard.press("Enter");
    const title = BehindPage.contentOf(window).locator("[data-fixture-content=pages-view-0]");
    await expect(title).toHaveAttribute("data-view", /./);
    await expect(TabDragFixture.tab(window, front)).toHaveAttribute("aria-selected", "true");
    await PageBridgeFixture.payloadAsync(window, "pages.allow", [sessions.origin]);
    return new BehindPage(mainProcess, sessions, asked, await title.getAttribute("data-view") ?? String.empty);
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    this.mainProcess.acceptFailures(unprotected);
    await this.sessions.stopAsync();
  }

  public async loadAsync(): Promise<void> {
    await PageBridgeFixture.evaluateAsync(this.mainProcess.window, (t, [id, url]) => t.navigateWebView("pages", id, url, false), [this.view, `${this.sessions.origin}/behind`] as const);
  }

  public async enterFrontPageAsync(): Promise<void> {
    const { window } = this.mainProcess;
    const box = await TabDragFixture.boxOfAsync(window.locator(`[data-tab-content="${front}"] webview`).first());
    await window.mouse.click(box.x + 60, box.y + 18);
    await expect.poll(() => this.mainProcess.readKeyboardFrameAsync()).toBe(`${this.sessions.origin}/second`);
  }

  public readAsync(code: string): Promise<unknown> {
    return this.mainProcess.application.evaluate(async ({ webContents }, script) =>
      await webContents.getAllWebContents().find(t => t.getURL().endsWith("/behind"))?.executeJavaScript(script) as unknown, code);
  }

  public showAsync(): Promise<void> {
    return TabDragFixture.tab(this.mainProcess.window, behind).click();
  }

  private static contentOf(window: Page): Locator {
    return window.locator(`[data-tab-content="${behind}"]`);
  }
}

test("a web page made behind another tab loads there out of sight, and shows without another load", async ({ mainProcess }) => {
  await using page = await BehindPage.openAsync(mainProcess, grabbing);
  await page.loadAsync();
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

test("a page made behind another tab that keeps asking for the focus gets no key the person types in the page in front or in the app's own field", async ({ mainProcess }) => {
  const { window } = mainProcess;
  await using page = await BehindPage.openAsync(mainProcess, grabbing);
  await page.enterFrontPageAsync();
  await window.keyboard.type("before ");

  await page.loadAsync();
  await expect(page.title).toHaveText("Behind");
  await expect.poll(async () => Number(await page.readAsync("globalThis.grabs"))).toBeGreaterThan(5);
  await window.keyboard.type("in the page", { delay: 30 });
  await expect.poll(async () => (await page.sessions.readStateAsync()).text).toBe("before in the page");
  const inPage = await mainProcess.readKeyboardFrameAsync();
  const address = window.locator(`[data-tab-content="${front}"] [data-fixture-content=pages-address]`);
  await address.click();
  await window.keyboard.type("in the app", { delay: 30 });

  await expect(address).toHaveValue("in the app");
  await expect(address).toBeFocused();
  expect(inPage).toBe(`${page.sessions.origin}/second`);
  expect((await page.sessions.readStateAsync()).text).toBe("before in the page");
  expect(await page.readAsync("document.getElementById(\"field\").value")).toBe(String.empty);
});

test("a box of a page nobody has seen yet waits for its tab, takes no key before that, and holds only its own page", async ({ mainProcess }) => {
  const { window } = mainProcess;
  mainProcess.application.context().on("dialog", () => undefined);
  await using page = await BehindPage.openAsync(mainProcess, asking);
  await page.enterFrontPageAsync();
  const box = window.locator(".nol-page-box-cover");

  await page.loadAsync();
  await expect(page.title).toHaveText("Asking");
  await window.keyboard.type("typed", { delay: 30 });
  await window.keyboard.press("Escape");
  await expect.poll(async () => (await page.sessions.readStateAsync()).text).toBe("typed");
  const whileBehind = [await box.count(), await page.title.textContent()];
  await page.showAsync();
  await expect(box.locator(".nol-page-box-text")).toHaveText("Welcome");
  await expect(async () => {
    if (await box.count() > 0)
      await box.getByRole("button", { name: "OK", exact: true }).click({ timeout: 1000 });
    expect(await box.count()).toBe(0);
  }).toPass({ timeout: 10_000 });

  await expect(page.title).toHaveText("Answered");
  expect(whileBehind).toEqual([0, "Asking"]);
  expect(page.asked).toEqual(["/behind"]);
});
