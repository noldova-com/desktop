/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import { expect, test as base } from "./fixtures/main-process-test.fixture.ts";
import { WebViewStuckFixture } from "./fixtures/web-view-stuck.fixture.ts";

const test = base.extend<{ stuck: WebViewStuckFixture }>({
  mainProcessArguments: ["--use-fake-device-for-media-stream"],
  stuck: async ({ mainProcess }, use) => {
    await mainProcess.prepareStartsAsync(t => t.evaluate(({ systemPreferences }) => {
      systemPreferences.askForMediaAccess = () => Promise.resolve(true);
      systemPreferences.getMediaAccessStatus = () => "granted";
    }));
    await using stuck = await WebViewStuckFixture.openAsync(mainProcess);
    await use(stuck);
  }
});
const endedProcess = /ends its page's process, since the page didn't leave when the person took back its camera or microphone/;
const readNote = "document.querySelector(\"#note\").value";
const writeNote = `${readNote} = "typed"; 0`;
const readCamera = "globalThis.stream?.getTracks()[0].readyState ?? \"none\"";
const useCamera = `navigator.mediaDevices.getUserMedia({ video: true }).then(t => { globalThis.stream = t; return ${readCamera}; })`;

async function chooseAsync(mainProcess: MainProcessFixture, stuck: WebViewStuckFixture, setting: string): Promise<void> {
  const choice = `${stuck.format("site", String.empty)} Camera ${setting}`;
  const field = mainProcess.window.locator("[data-fixture-content=pages-permission]");
  await field.fill(choice);
  await field.press("Enter");
  await expect(field).toHaveAttribute("data-choices", choice, { timeout: 15_000 });
}

async function holdLeavingAsync(mainProcess: MainProcessFixture): Promise<void> {
  await mainProcess.application.evaluate(async ({ webContents }) => {
    const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
    await first?.mainFrame.executeJavaScript("addEventListener('beforeunload', t => t.preventDefault()); 0", true);
  });
}

test("a page loses its camera as the person takes it back, though it asks to stay, and keeps its place while another tab isn't touched", async ({ mainProcess, stuck }) => {
  await chooseAsync(mainProcess, stuck, "Allow");
  await stuck.showAsync(0, stuck.format("site", "/calm"), "calm");
  await stuck.showAsync(0, stuck.format("site", "/again"), "again");
  await stuck.runAsync(0, "history.pushState({ step: 1 }, \"\", \"/again?moved\"); 0");
  await stuck.showAsync(1, stuck.format("site", "/calm"), "calm");
  await stuck.runAsync(1, writeNote);
  expect(await stuck.runAsync(0, useCamera)).toBe("live");
  await holdLeavingAsync(mainProcess);

  await chooseAsync(mainProcess, stuck, "Block");

  await stuck.expectShownAsync(0, "again?moved");
  expect(await stuck.runAsync(0, readCamera)).toBe("none");
  expect(await stuck.runAsync(0, `[location.search, history.state?.step, ${readNote}].join("|")`)).toBe("?moved|1|");
  expect(await stuck.readHistoryAsync(0)).toEqual(["/calm", "/again", "/again"]);
  expect(await stuck.runAsync(1, readNote)).toBe("typed");
  const kinds = await stuck.readKindsAsync();
  expect(kinds.filter(t => t === "DevicesEnded")).toHaveLength(1);
  expect(kinds).not.toContain("Crashed");
});

test("a page loses its camera at once though its site doesn't answer", async ({ mainProcess, stuck }) => {
  await chooseAsync(mainProcess, stuck, "Allow");
  await stuck.loadAsync(0, stuck.format("site", "/slow"));
  await expect.poll(() => stuck.hasHeld).toBe(true);
  stuck.letGo();
  await stuck.expectShownAsync(0, "slow");
  expect(await stuck.runAsync(0, useCamera)).toBe("live");

  await chooseAsync(mainProcess, stuck, "Block");

  expect(await stuck.runAsync(0, `(${readCamera}) + " " + (document.querySelector("#note") === null)`)).toBe("none true");
  await expect.poll(() => stuck.runAsync(0, "document.title")).toBe("slow");
  await expect.poll(() => stuck.hasHeld).toBe(true);
  stuck.letGo();
  await stuck.expectShownAsync(0, "slow");
  expect(await stuck.runAsync(0, readNote)).toBe("");
  expect(await stuck.readHistoryAsync(0)).toEqual(["/slow"]);
});

test("a page loses its camera while the person's next page is still on its way, and that page is shown", async ({ mainProcess, stuck }) => {
  await chooseAsync(mainProcess, stuck, "Allow");
  await stuck.showAsync(0, stuck.format("site", "/calm"), "calm");
  expect(await stuck.runAsync(0, useCamera)).toBe("live");
  await stuck.loadAsync(0, stuck.format("site", "/slow"));
  await expect.poll(() => stuck.hasHeld).toBe(true);

  await chooseAsync(mainProcess, stuck, "Block");

  await expect.poll(() => {
    stuck.letGo();
    return stuck.view(0).textContent();
  }).toBe("slow");
  expect(await stuck.runAsync(0, readCamera)).toBe("none");
  expect(await stuck.readHistoryAsync(0)).toEqual(["/calm", "/slow"]);
  const kinds = await stuck.readKindsAsync();
  expect(kinds.filter(t => t === "DevicesEnded")).toHaveLength(1);
  expect(kinds).not.toContain("Crashed");
  expect(mainProcess.acceptFailures(endedProcess)).toHaveLength(1);
});

test("a page that stopped responding loses its camera with its process and loads again", async ({ mainProcess, stuck }) => {
  await chooseAsync(mainProcess, stuck, "Allow");
  await stuck.showAsync(0, stuck.format("site", "/calm"), "calm");
  await stuck.showAsync(0, stuck.format("site", "/loop"), "loop");
  expect(await stuck.runAsync(0, useCamera)).toBe("live");
  await stuck.hangAsync(0);

  await chooseAsync(mainProcess, stuck, "Block");

  await stuck.expectShownAsync(0, "loop");
  expect(await stuck.runAsync(0, readCamera)).toBe("none");
  expect(await stuck.readHistoryAsync(0)).toEqual(["/calm", "/loop"]);
  const kinds = await stuck.readKindsAsync();
  expect(kinds.filter(t => t === "DevicesEnded")).toHaveLength(1);
  expect(kinds).not.toContain("Crashed");
  expect(mainProcess.acceptFailures(endedProcess)).toHaveLength(1);
});

test("a page that stopped responding loses its camera, and what the person typed in a tab that shares its process stays", async ({ mainProcess, stuck }) => {
  await chooseAsync(mainProcess, stuck, "Allow");
  await stuck.showAsync(0, stuck.format("site", "/loop"), "loop");
  await stuck.showAsync(1, stuck.format("other", "/framed"), "framed");
  await expect.poll(() => stuck.readProcessAsync(1, true)).toBe(await stuck.readProcessAsync(0));
  await stuck.runAsync(1, writeNote, true);
  expect(await stuck.runAsync(0, useCamera)).toBe("live");
  await stuck.hangAsync(0);

  await chooseAsync(mainProcess, stuck, "Block");

  await stuck.expectShownAsync(0, "loop");
  expect(await stuck.runAsync(0, readCamera)).toBe("none");
  expect(await stuck.runAsync(1, readNote, true)).toBe("typed");
  expect(await stuck.readKindsAsync()).not.toContain("Crashed");
});

test("the page of a sent form loses its camera and is sent again only after the person's yes", async ({ mainProcess, stuck }) => {
  await chooseAsync(mainProcess, stuck, "Allow");
  await stuck.showAsync(0, stuck.format("site", "/calm"), "calm");
  await stuck.sendFormAsync(0, "/again");
  await stuck.expectShownAsync(0, "again");
  expect(await stuck.runAsync(0, useCamera)).toBe("live");

  await chooseAsync(mainProcess, stuck, "Block");

  await stuck.expectQuestionAsync();
  await mainProcess.checkpointAsync("web-view-devices-ended");
  expect(await stuck.runAsync(0, readCamera)).toBe("none");
  expect(stuck.formCount).toBe(1);
  await stuck.sendAgainAsync();
  await expect.poll(() => stuck.formCount).toBe(2);
  await stuck.expectShownAsync(0, "again");
});
