/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { CommandSearchFixture } from "./fixtures/command-search.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";
import { TabDragFixture } from "./fixtures/tab-drag.fixture.ts";
import { WebViewSessionsFixture } from "./fixtures/web-view-sessions.fixture.ts";

const unprotected = /This system protects no secrets, so no web view's session is kept for the next start\./u;
const front = "document/pages.page/keeping";
const behind = "document/pages.page/behind";

test("a web page made behind another tab loads there while the page in front keeps the keyboard, and shows without another load", async ({ mainProcess }) => {
  const { window } = mainProcess;
  const asked: string[] = [];
  const sessions = await WebViewSessionsFixture.startAsync(mainProcess, (request, response) => {
    if (request.url !== "/behind")
      return false;
    asked.push(request.url);
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
      .end("<!doctype html><title>Behind</title><input id=\"field\" autofocus><script>focus(); document.getElementById(\"field\").focus();</script>");
    return true;
  });
  const readBehindAsync = (code: string): Promise<unknown> => mainProcess.application.evaluate(async ({ webContents }, script) =>
    await webContents.getAllWebContents().find(t => t.getURL().endsWith("/behind"))?.executeJavaScript(script) as unknown, code);
  try {
    await sessions.showTwoPagesAsync();
    await CommandSearchFixture.searchAsync(window, "Open the page behind");
    await window.keyboard.press("Enter");
    const content = window.locator(`[data-tab-content="${behind}"]`);
    const view = content.locator("[data-fixture-content=pages-view-0]");
    await expect(view).toHaveAttribute("data-view", /./);
    await expect(TabDragFixture.tab(window, front)).toHaveAttribute("aria-selected", "true");
    await PageBridgeFixture.payloadAsync(window, "pages.allow", [sessions.origin]);
    const box = await TabDragFixture.boxOfAsync(window.locator(`[data-tab-content="${front}"] webview`).first());
    await window.mouse.click(box.x + 60, box.y + 18);
    await expect.poll(() => mainProcess.readKeyboardFrameAsync()).toBe(`${sessions.origin}/second`);
    await window.keyboard.type("be");
    await expect.poll(async () => (await sessions.readStateAsync()).text).toBe("be");

    await PageBridgeFixture.evaluateAsync(window, (t, [id, url]) => t.navigateWebView("pages", id, url, false), [await view.getAttribute("data-view") ?? String.empty, `${sessions.origin}/behind`] as const);
    await expect(view).toHaveText("Behind");
    await expect.poll(() => readBehindAsync("document.readyState")).toBe("complete");
    await readBehindAsync("globalThis.isKept = true");
    await window.keyboard.type("hind");
    await expect.poll(async () => (await sessions.readStateAsync()).text).toBe("behind");
    const [shown, hidden] = [await TabDragFixture.boxOfAsync(window.locator(`[data-tab-content="${front}"]`)), await TabDragFixture.boxOfAsync(content)];
    const whileBehind = [await mainProcess.readKeyboardFrameAsync(), await content.evaluate(t => [getComputedStyle(t).visibility, t.matches("[inert]")]), hidden];
    await TabDragFixture.tab(window, behind).click();
    await expect(content.locator("webview").first()).toBeVisible();

    expect(whileBehind).toEqual([`${sessions.origin}/second`, ["hidden", true], shown]);
    await expect.poll(() => readBehindAsync("[globalThis.isKept, document.getElementById(\"field\").value]")).toEqual([true, ""]);
    expect(asked).toEqual(["/behind"]);
    await mainProcess.checkpointAsync("web-view-behind");
  }
  finally {
    mainProcess.acceptFailures(unprotected);
    await sessions.stopAsync();
  }
});
