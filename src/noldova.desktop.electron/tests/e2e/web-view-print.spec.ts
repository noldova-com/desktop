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
  await mainProcess.stopTracingAsync();
  await mainProcess.restartAsync();
  await using prints = await WebViewPrintFixture.openAsync(mainProcess);
  await prints.loadAsync("/page");
  const other = await prints.addOtherFrameAsync();
  const both = "print(); document.execCommand(\"PRINT\")";

  expect(await prints.printEverywhereAsync()).toEqual(new Array(10).fill("shown"));
  expect(await prints.printAsync(both, other)).toEqual(["refused", "refused"]);
  await expect.poll(() => prints.readRefusedRequestsAsync()).toEqual([`print ${prints.otherOrigin}`]);
  await prints.pressAsync(110, 50);
  expect(await prints.printAsync(both, other)).toEqual(["refused", "refused"]);
  await prints.pressAsync(220, 20, other);
  expect(await prints.printAsync(both, other)).toEqual(["shown", "shown"]);
  expect(await prints.printAsync(both, await prints.addNestedFrameAsync())).toEqual(["shown", "shown"]);
  await mainProcess.checkpointAsync("web-view-print-frames");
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
  const other = await prints.addButtonFrameAsync();
  await prints.pressAsAgentAsync(170, 60, other);
  await prints.clickAsAgentAsync(170, 20);
  expect(await prints.readAnswersAsync()).toEqual(["refused", "refused"]);
  await prints.clickAsAgentAsync(50, 20);
  expect(await prints.readAnswersAsync()).toEqual(["refused"]);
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

test("a page whose debugger session starts again keeps the print rule, though the page replaced what the rule uses, and so does the site's next page", async ({ mainProcess }) => {
  await using prints = await WebViewPrintFixture.openAsync(mainProcess);
  await prints.loadAsync("/curious");
  await prints.attachAgainAsync();

  expect(await prints.printAsync("print()")).toEqual(["shown"]);
  await prints.controlAsync(true);
  expect(await prints.printAsync("print()")).toEqual(["refused"]);
  await prints.loadAsync("/curious");
  expect(await prints.printAsync("print()")).toEqual(["refused"]);
  await prints.controlAsync(false);
  expect(await prints.printAsync("print()")).toEqual(["shown"]);
});

test("a frame of another site whose print rule the engine refused loads with its scripts in a person's tab and may print, as its page does", async ({ mainProcess }) => {
  await WebViewPrintFixture.withholdRuleAsync(mainProcess, true);
  await using prints = await WebViewPrintFixture.openAsync(mainProcess);
  await prints.loadAsync("/page");

  await prints.addEarlyFrameAsync();

  expect(await prints.readAnswersAsync()).toEqual(["shown"]);
  expect(await prints.printAsync("print()")).toEqual(["shown"]);
  expect(prints.acceptMissingRule().some(t => t.includes("loads a frame with its scripts"))).toBe(true);
});

test("a frame of another site whose print rule the engine refused loads without its scripts in a tab an agent acts in, and the agent keeps the tab", async ({ mainProcess }) => {
  await WebViewPrintFixture.withholdRuleAsync(mainProcess, true);
  await using prints = await WebViewPrintFixture.openAsync(mainProcess);
  await prints.loadAsync("/page");
  await prints.controlAsync(true);

  await prints.addEarlyFrameAsync();

  expect(await prints.printAsync("print()")).toEqual(["refused"]);
  expect(prints.acceptMissingRule().some(t => t.includes("loads a frame without its scripts"))).toBe(true);
});

test("a page that loads before the engine confirmed the print rule has no dialogs, and neither has a frame of another site in it, which loads with its scripts, though the page's server allows both", async ({ mainProcess }) => {
  await WebViewPrintFixture.withholdRuleAsync(mainProcess);
  await using prints = await WebViewPrintFixture.openAsync(mainProcess);
  await prints.loadAsync("/plain");

  expect(await prints.printIgnoredAsync("print(); document.execCommand(\"print\")")).toHaveLength(2);
  await prints.addEarlyFrameAsync();
  expect((await prints.readIgnoredAsync()).map(t => t.includes("sandboxed"))).toEqual([true]);
  const noted = prints.acceptMissingRule();
  expect(["opens no dialogs", "loads a frame with its scripts"].filter(t => noted.some(line => line.includes(t)))).toHaveLength(2);
});

test("an agent takes a page that waits for its next page's answer at once, presses nothing there, and the next page opens no dialog", async ({ mainProcess }) => {
  await using prints = await WebViewPrintFixture.openAsync(mainProcess);
  await prints.loadAsync("/page");
  await prints.leaveForHeldPageAsync();

  expect(await prints.succeedsAsync("pages.control", { view: 0, isControlled: true })).toBe(true);
  expect(await prints.succeedsAsync("pages.click", { view: 0, x: 50, y: 20 })).toBe(false);
  expect(await prints.peekAnswersAsync()).toEqual([]);
  await prints.releasePageAsync("/early", true);

  expect(await prints.readAnswersAsync()).toHaveLength(1);
  expect(await prints.readAsync("self.confirm()")).toBe(false);
  expect(await prints.printAsync("print()")).toEqual(["refused"]);
  expect(prints.acceptMissingRule().map(t => t.includes("opens no dialogs until it is loaded again"))).toEqual([true]);
});

test("a page whose agent lets go while it waits for its next page's answer gets that page with its dialogs", async ({ mainProcess }) => {
  await using prints = await WebViewPrintFixture.openAsync(mainProcess);
  await prints.loadAsync("/page");
  await prints.controlAsync(true);
  await prints.leaveForHeldPageAsync();

  await prints.controlAsync(false);
  await prints.releasePageAsync("/empty", false);

  await expect(async () => expect(await prints.printAsync("print()")).toEqual(["shown"])).toPass({ timeout: 20_000 });
  expect(prints.acceptMissingRule()).toEqual([]);
});
