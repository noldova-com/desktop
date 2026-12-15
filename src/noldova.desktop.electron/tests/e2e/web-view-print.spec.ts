/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { WebViewPrintFixture } from "./fixtures/web-view-print.fixture.ts";

test("a page and the frames of its own site print without a press, while a frame of another site prints only after a press in that frame, not after one in the page", async ({ mainProcess }) => {
  await using prints = await WebViewPrintFixture.openAsync(mainProcess);
  await prints.loadAsync("/page");
  const other = await prints.addOtherFrameAsync();
  const both = "print(); document.execCommand(\"PRINT\")";

  expect(await prints.printEverywhereAsync()).toEqual(new Array(10).fill("shown"));
  expect(await prints.printAsync(both, other)).toEqual(["refused", "refused"]);
  await expect.poll(() => prints.readRefusedRequestsAsync()).toEqual([`print ${prints.otherOrigin}`]);
  await prints.pressAsync(90, 80);
  expect(await prints.printAsync(both, other)).toEqual(["refused", "refused"]);
  await prints.pressAsync(220, 20, other);
  expect(await prints.printAsync(both, other)).toEqual(["shown", "shown"]);
  expect(await prints.printAsync(both, await prints.addNestedFrameAsync())).toEqual(["shown", "shown"]);
});

test("a view an agent controls opens no print dialog, from a script or the agent's click, on this page or the next, tells the window part and the runtime part, and prints again once the agent lets go", async ({ mainProcess }) => {
  await using prints = await WebViewPrintFixture.openAsync(mainProcess);
  await prints.loadAsync("/page");
  await prints.controlAsync(true);

  expect(await prints.printEverywhereAsync()).toEqual(new Array(10).fill("refused"));
  await prints.clickAsAgentAsync(50, 20);
  expect(await prints.readAnswersAsync()).toEqual(["refused"]);
  await expect.poll(() => prints.readRefusedRequestsAsync()).toContain(`print ${prints.origin}`);
  expect(await prints.readRuntimeEventsAsync()).toContain("RequestRefused");
  await prints.loadAsync("/empty");
  expect(await prints.printAsync("print()")).toEqual(["refused"]);
  await prints.controlAsync(false);
  expect(await prints.printAsync("print()")).toEqual(["shown"]);
});

test("a print a page asks for while it loads waits for its load, shows once, and is refused when an agent has taken the page by then", async ({ mainProcess }) => {
  await using prints = await WebViewPrintFixture.openAsync(mainProcess);
  for (const isControlled of [false, true]) {
    const answer = isControlled ? "refused" : "shown";
    await prints.loadAsync("/slow", "interactive");
    await expect.poll(() => prints.countHeldImages()).toBe(1);
    expect(await prints.peekAnswersAsync()).toEqual([]);

    await prints.controlAsync(isControlled);
    prints.releaseImage();

    await expect.poll(() => prints.peekAnswersAsync()).toContain(answer);
    expect(await prints.printAsync("null")).toEqual([answer]);
  }
});

test("a view an agent controls refuses the print of its first page's first script, in a view that showed no page yet and on a page of another site", async ({ mainProcess }) => {
  await using prints = await WebViewPrintFixture.openAsync(mainProcess);
  await prints.controlAsync(true, 1);
  await prints.navigateAsync(1, "/early");
  expect(await prints.readAnswersAsync()).toEqual(["refused"]);

  await prints.controlAsync(true);
  await prints.loadAsync("/early", "complete", prints.otherOrigin);
  expect(await prints.readAnswersAsync()).toEqual(["refused"]);
});

test("a page that loads before the engine confirmed the print rule has no dialogs, so neither it nor a frame of another site prints, though the page's server allows it", async ({ mainProcess }) => {
  await WebViewPrintFixture.withholdRuleAsync(mainProcess);
  await using prints = await WebViewPrintFixture.openAsync(mainProcess);
  await prints.loadAsync("/plain");
  const other = await prints.addOtherFrameAsync();
  const both = "print(); document.execCommand(\"print\")";

  expect(await prints.printIgnoredAsync(both)).toHaveLength(2);
  expect(await prints.printIgnoredAsync(both, other)).toHaveLength(2);
  expect(prints.acceptMissingRule().some(t => t.includes("opens no dialogs"))).toBe(true);
});
