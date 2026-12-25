/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { expect, test as base } from "./fixtures/main-process-test.fixture.ts";
import { WebViewStuckFixture } from "./fixtures/web-view-stuck.fixture.ts";

const test = base.extend<{ stuck: WebViewStuckFixture }>({
  stuck: async ({ mainProcess }, use) => {
    await using stuck = await WebViewStuckFixture.openAsync(mainProcess);
    await use(stuck);
  }
});
const endedProcess = /ends its page's process, since the page didn't respond/;
const endedScript = /ends its page's running script, since the page didn't respond/;
const readNote = "document.querySelector(\"#note\").value";
const writeNote = `${readNote} = "typed"; 0`;

test("the person reloads or leaves a page that stopped responding, and its history stays", async ({ mainProcess, stuck }) => {
  await stuck.showAsync(0, stuck.format("site", "/calm"), "calm");
  await stuck.showAsync(0, stuck.format("site", "/again"), "again");
  await stuck.hangAsync(0);

  expect(await stuck.actAsync(0, "Reload")).toEqual({ kind: "Started" });
  await stuck.expectShownAsync(0, "again");
  expect(await stuck.readHistoryAsync(0)).toEqual(["blank", "/calm", "/again"]);

  await stuck.hangAsync(0);
  expect(await stuck.loadAsync(0, stuck.format("site", "/leave"))).toEqual({ kind: "Started" });
  await stuck.expectShownAsync(0, "leave");
  await stuck.hangAsync(0);
  await stuck.showAsync(0, stuck.format("site", "/loop"), "loop");
  await stuck.hangAsync(0);
  expect(await stuck.actAsync(0, "Back")).toEqual({ kind: "Started" });
  await stuck.expectShownAsync(0, "leave");

  expect(await stuck.readHistoryAsync(0)).toEqual(["blank", "/calm", "/again", "/leave", "/loop"]);
  expect(await stuck.readKindsAsync()).not.toContain("Crashed");
  expect(mainProcess.acceptFailures(endedProcess)).toHaveLength(4);
  await mainProcess.checkpointAsync("web-view-stuck");
});

test("a page that answers keeps its process while its next page's server is slow, and a busy one stays when the load becomes a download", async ({ stuck }) => {
  await stuck.showAsync(0, stuck.format("site", "/calm"), "calm");
  const calm = await stuck.readProcessAsync(0);
  await stuck.runAsync(0, writeNote);
  await stuck.loadAsync(0, stuck.format("site", "/slow"));
  await expect.poll(() => stuck.hasHeld).toBe(true);
  await stuck.showAsync(1, stuck.format("site", "/busy"), "busy");
  await stuck.runAsync(1, writeNote);
  const busy = await stuck.readProcessAsync(1);
  await stuck.hangAsync(1);

  await stuck.loadAsync(1, stuck.format("site", "/file"));
  await stuck.expectShownAsync(1, "done");

  expect([await stuck.runAsync(1, readNote), await stuck.readProcessAsync(1)]).toEqual(["typed", busy]);
  expect(await stuck.runAsync(0, readNote)).toBe("typed");
  stuck.letGo();
  await stuck.expectShownAsync(0, "slow");
  expect(await stuck.readProcessAsync(0)).toBe(calm);
});

test("a busy page stays while the person only goes back within it", async ({ stuck }) => {
  await stuck.showAsync(0, stuck.format("site", "/busy"), "busy");
  await stuck.runAsync(0, `history.pushState(1, "", "/busy?moved"); ${writeNote}`);
  const busy = await stuck.readProcessAsync(0);
  await stuck.hangAsync(0);

  expect(await stuck.actAsync(0, "Back")).toEqual({ kind: "Started" });
  await expect.poll(() => stuck.answersAsync(0)).toBe(true);

  expect(await stuck.runAsync(0, `[document.title, location.search, ${readNote}].join("|")`)).toBe("done||typed");
  expect(await stuck.readProcessAsync(0)).toBe(busy);
});

test("a stuck page that shares its process with another tab is reloaded, and what the person typed there stays", async ({ mainProcess, stuck }) => {
  await stuck.showAsync(0, stuck.format("site", "/loop"), "loop");
  await stuck.showAsync(1, stuck.format("other", "/framed"), "framed");
  await expect.poll(() => stuck.readProcessAsync(1, true)).toBe(await stuck.readProcessAsync(0));
  await stuck.runAsync(1, writeNote, true);
  await stuck.hangAsync(0);

  expect(await stuck.actAsync(0, "Reload")).toEqual({ kind: "Started" });
  await stuck.expectShownAsync(0, "loop");

  expect(await stuck.runAsync(1, readNote, true)).toBe("typed");
  expect(await stuck.readKindsAsync()).not.toContain("Crashed");
  expect(mainProcess.acceptFailures(endedScript)).toHaveLength(1);
});

test("the page of a sent form that stopped responding is sent again after the person's yes", async ({ mainProcess, stuck }) => {
  await stuck.showAsync(0, stuck.format("site", "/calm"), "calm");
  await stuck.sendFormAsync(0, "/loop");
  await stuck.expectShownAsync(0, "loop");
  await stuck.hangAsync(0);

  expect(await stuck.actAsync(0, "Reload")).toEqual({ kind: "Started" });
  await stuck.expectQuestionAsync();
  expect(stuck.formCount).toBe(1);
  await stuck.sendAgainAsync();
  await expect.poll(() => stuck.formCount).toBe(2);
  await stuck.expectShownAsync(0, "loop");

  expect(await stuck.readKindsAsync()).not.toContain("Crashed");
  expect(mainProcess.acceptFailures(endedScript)).toHaveLength(1);
  await mainProcess.checkpointAsync("web-view-stuck-form");
});

test("the page of a sent form that stops responding while it still loads is sent again after the person's yes", async ({ mainProcess, stuck }) => {
  await stuck.showAsync(0, stuck.format("site", "/calm"), "calm");
  await stuck.sendFormAsync(0, "/spin");

  expect(await stuck.actAsync(0, "Reload")).toEqual({ kind: "Started" });
  await stuck.expectQuestionAsync();
  await stuck.sendAgainAsync();
  await expect.poll(() => stuck.formCount).toBe(2);
  await stuck.expectShownAsync(0, "spin");

  expect(await stuck.readKindsAsync()).not.toContain("Crashed");
  expect(mainProcess.acceptFailures(endedScript)).toHaveLength(1);
  await mainProcess.checkpointAsync("web-view-stuck-form-loading");
});

test("the form of a page that is stuck while it loads isn't sent again when the person presses Stop after their yes", async ({ mainProcess, stuck }) => {
  await stuck.showAsync(0, stuck.format("site", "/calm"), "calm");
  await stuck.sendFormAsync(0, "/spin");
  expect(await stuck.actAsync(0, "Reload")).toEqual({ kind: "Started" });
  await stuck.expectQuestionAsync();
  await stuck.sendAgainAsync();

  expect(await stuck.actAsync(0, "Stop")).toEqual({ kind: "Started" });
  await expect.poll(() => mainProcess.acceptFailures(endedScript).length).toBe(1);
  await stuck.showAsync(0, stuck.format("site", "/calm"), "calm");

  expect(stuck.formCount).toBe(1);
  await mainProcess.checkpointAsync("web-view-stuck-form-stopped");
});
