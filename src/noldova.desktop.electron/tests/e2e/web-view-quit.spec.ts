/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";

import "@noldova/context.core";

import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { TabDragFixture } from "./fixtures/tab-drag.fixture.ts";
import { WebViewSessionsFixture } from "./fixtures/web-view-sessions.fixture.ts";

const unprotected = /This system protects no secrets, so no web view's session is kept for the next start\./u;

test("the app quits cleanly while a web view's new page still waits to load its address", async ({ mainProcess }) => {
  const sessions = await WebViewSessionsFixture.startAsync(mainProcess);
  try {
    await mainProcess.stopTracingAsync();
    const window = mainProcess.window;
    await window.addInitScript(() => {
      Reflect.deleteProperty(Element.prototype, "moveBefore");
    });
    await window.reload();
    await mainProcess.useViewportAsync(1280, 720);
    await sessions.showTwoPagesAsync();
    await mainProcess.application.evaluate(({ app }) => {
      app.on("web-contents-created", (_event, contents) => {
        const tools = contents.debugger;
        const send = tools.sendCommand.bind(tools);
        tools.sendCommand = (...values) => {
          tools.sendCommand = send;
          send("Runtime.evaluate", { expression: "for (;;);" }).catch(() => undefined);
          setImmediate(() => app.quit());
          return send(...values);
        };
      });
    });
    const ended = once(mainProcess.application.process(), "exit");

    await TabDragFixture.dragOntoPlateAsync(window, "document/pages.page/keeping", "document/notes.note/1", "Right");
    await window.mouse.up().catch(() => undefined);

    expect(await ended).toEqual([0, null]);
    mainProcess.acceptFailures(unprotected);
  }
  finally {
    await sessions.stopAsync();
  }
});
