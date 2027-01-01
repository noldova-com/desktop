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

for (const way of ["quit", "window"])
  test(`the app ends cleanly when a web view still waits to load its first page, by ${way === "quit" ? "quitting" : "ending its window"}`, async ({ mainProcess }) => {
    await mainProcess.stopTracingAsync();
    const window = mainProcess.window;
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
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
    await window.keyboard.press("Enter").catch(() => undefined);

    expect(await ended).toEqual([0, null]);
  });
