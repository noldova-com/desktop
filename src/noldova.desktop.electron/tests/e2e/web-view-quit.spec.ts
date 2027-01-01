/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";

import "@noldova/context.core";

import { CommandSearchFixture } from "./fixtures/command-search.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";

const address = "http://127.0.0.1:9/";
const connected = /^main: \S+ Web view \S+ of pages had its page, but the window never said so, so the main process connected them\.$/u;

for (const way of ["quit", "window"])
  test(`the app ends cleanly while a web view's first address still waits for its page, by ${way === "quit" ? "quitting" : "ending its window"}`, async ({ mainProcess }) => {
    await mainProcess.stopTracingAsync();
    const window = mainProcess.window;
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
    await window.evaluate(() => document.addEventListener("dom-ready", event => event.stopImmediatePropagation(), true));
    await mainProcess.application.evaluate(({ app, BrowserWindow }, end) => {
      app.on("web-contents-created", (_event, contents) => {
        const tools = contents.debugger;
        const send = tools.sendCommand.bind(tools);
        tools.sendCommand = (...values) => {
          tools.sendCommand = send;
          send("Runtime.evaluate", { expression: "for (;;);" }).catch(() => undefined);
          setImmediate(() => {
            if (end === "window")
              BrowserWindow.getAllWindows()[0]?.destroy();
            app.quit();
          });
          return send(...values);
        };
      });
    }, way);
    const child = mainProcess.application.process();
    const ended = once(child, "exit");
    await CommandSearchFixture.searchAsync(window, "Open the page");
    await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
    await window.keyboard.press("Enter");
    const views = [0, 1].map(t => window.locator(`[data-fixture-content=pages-view-${t}]`));
    for (const view of views)
      await expect(view).toHaveAttribute("data-view", /./);
    const ids = await Promise.all(views.map(async t => await t.getAttribute("data-view") ?? String.empty));
    await PageBridgeFixture.payloadAsync(window, "pages.allow", [new URL(address).origin]);

    await PageBridgeFixture.evaluateAsync(window, (t, [shown, url]) => {
      for (const id of shown)
        void t.navigateWebView("pages", id, url, false);
    }, [ids, address] as const);

    expect(await ended).toEqual([0, null]);
    expect(mainProcess.acceptFailures(connected).length).toBeGreaterThan(0);
  });
