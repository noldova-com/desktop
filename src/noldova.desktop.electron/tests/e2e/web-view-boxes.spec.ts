/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { MediaFixture } from "./fixtures/media.fixture.ts";
import { TabDragFixture } from "./fixtures/tab-drag.fixture.ts";
import { WebViewBoxFixture } from "./fixtures/web-view-box.fixture.ts";

test("a page's alert, confirm and prompt wait in a box over that page that names the site, give the page the person's answer, and leave the rest of the window usable", async ({ mainProcess }) => {
  const window = mainProcess.window;
  await using boxes = await WebViewBoxFixture.openAsync(mainProcess);
  expect(await boxes.countDialogListenersAsync()).toEqual([1, 1]);

  await boxes.startAsync("alert(\"Saved.\\nTwice.\"); \"went on\"");
  await boxes.expectBoxAsync(`${boxes.site} says`, "Saved.\nTwice.");
  expect(await boxes.box.getByRole("button").allTextContents()).toEqual(["OK"]);
  await expect(boxes.box.getByRole("checkbox")).toHaveCount(0);
  const [cover, page] = [await boxes.box.boundingBox(), await window.locator("webview").first().boundingBox()];
  expect(cover).toEqual(page);
  await TabDragFixture.tab(window, "document/pages.page/1").click();
  await expect(boxes.box).toHaveCount(1);
  expect(await boxes.readAnswersAsync()).toEqual([]);
  await boxes.pressAsync("OK");
  await boxes.expectAnswerAsync("went on");

  for (const [name, answer] of [["OK", true], ["Cancel", false]] as const) {
    await boxes.startAsync("confirm(\"Go on?\")");
    await boxes.expectBoxAsync(`${boxes.site} asks`, "Go on?");
    await boxes.pressAsync(name);
    await boxes.expectAnswerAsync(answer);
  }

  await boxes.startAsync("prompt(\"Name?\", \"Untitled\")");
  await boxes.expectBoxAsync(`${boxes.site} asks`, "Name?");
  const field = boxes.box.getByRole("textbox");
  await expect(field).toHaveValue("Untitled");
  await field.fill("Ideas");
  await boxes.pressKeyAsync("Enter");
  await boxes.expectAnswerAsync("Ideas");
  await boxes.startAsync("prompt(\"Name?\")");
  await boxes.box.getByRole("textbox").focus();
  await boxes.pressKeyAsync("Escape");
  await boxes.expectAnswerAsync(null);
  expect(await boxes.menus.readRefusedRequestsAsync()).toEqual([]);
  await mainProcess.checkpointAsync("web-view-boxes-answered");
});

test("a page the person told to show no more boxes shows none of the three, until the person loads it again", async ({ mainProcess }) => {
  await using boxes = await WebViewBoxFixture.openAsync(mainProcess);
  await boxes.startAsync("confirm(\"First?\")");
  await boxes.expectBoxAsync(`${boxes.site} asks`, "First?");
  await boxes.pressAsync("OK");
  await boxes.expectAnswerAsync(true);
  await boxes.startAsync("confirm(\"Second?\")");
  await boxes.expectBoxAsync(`${boxes.site} asks`, "Second?");
  await boxes.box.getByRole("checkbox", { name: "Don’t show more boxes from this page" }).check();
  await boxes.pressAsync("OK");
  await boxes.expectAnswerAsync(true);

  expect(await boxes.menus.readAsync("[confirm(\"Third?\"), prompt(\"Third?\"), alert(\"Third.\") ?? null]")).toEqual([false, null, null]);
  await expect(boxes.box).toHaveCount(0);
  await expect.poll(() => boxes.menus.readRefusedRequestsAsync()).toContain(`box ${boxes.menus.origin}`);
  await boxes.reloadAsync();
  await expect.poll(() => boxes.readLoadsAsync()).toEqual(["/menus"]);
  await expect.poll(() => boxes.menus.readAsync("document.readyState")).toBe("complete");
  await boxes.startAsync("confirm(\"Again?\")");
  await boxes.expectBoxAsync(`${boxes.site} asks`, "Again?");
  await expect(boxes.box.getByRole("checkbox")).toHaveCount(0);
  await boxes.pressAsync("Cancel");
});

test("a frame of the page's site shows its box, one of another site gets no as its answer, and the page's own words reach no event or log", async ({ mainProcess }) => {
  await using boxes = await WebViewBoxFixture.openAsync(mainProcess);
  const own = await boxes.menus.addFrameAsync(boxes.menus.origin);
  await boxes.startAsync("confirm(\"Own?\")", own);
  await boxes.expectBoxAsync(`${boxes.site} asks`, "Own?");
  await boxes.pressAsync("OK");
  await boxes.expectAnswerAsync(true);
  await boxes.startAsync("prompt(\"Own name?\")", own);
  await boxes.expectBoxAsync(`${boxes.site} asks`, "Own name?");
  await boxes.box.getByRole("textbox").fill("Ideas");
  await boxes.pressAsync("OK");
  await boxes.expectAnswerAsync("Ideas");

  const other = await boxes.menus.addFrameAsync(boxes.menus.otherOrigin);
  expect(await boxes.menus.readAsync("[confirm(\"Far?\"), prompt(\"Far?\"), alert(\"Far.\") ?? null]", other)).toEqual([false, null, null]);
  await expect(boxes.box).toHaveCount(0);
  await expect.poll(() => boxes.menus.readRefusedRequestsAsync()).toEqual([`box ${boxes.menus.otherOrigin}`]);
  expect(await boxes.menus.readDetailsAsync("RequestRefused")).toEqual([JSON.stringify({ request: "box", origin: boxes.menus.otherOrigin })]);
});

test("a page an agent controls gets no as its answer at once, and so does the box that was open when the agent took the page", async ({ mainProcess }) => {
  await using boxes = await WebViewBoxFixture.openAsync(mainProcess);
  await boxes.startAsync("prompt(\"Name?\")");
  await boxes.expectBoxAsync(`${boxes.site} asks`, "Name?");
  await boxes.controlAsync(true);
  await boxes.expectAnswerAsync(null);
  await expect(boxes.box).toHaveCount(0);

  expect(await boxes.menus.readAsync("[confirm(\"Go on?\"), prompt(\"Name?\"), alert(\"Saved.\") ?? null]")).toEqual([false, null, null]);
  await expect.poll(() => boxes.menus.readRefusedRequestsAsync()).toContain(`box ${boxes.menus.origin}`);
  await boxes.controlAsync(false);
  await boxes.startAsync("confirm(\"Go on?\")");
  await boxes.expectBoxAsync(`${boxes.site} asks`, "Go on?");
  await boxes.pressAsync("OK");
  await boxes.expectAnswerAsync(true);
});

test("a page out of sight gets no as its answer, and hiding a page ends its open box", async ({ mainProcess }) => {
  const window = mainProcess.window;
  await using boxes = await WebViewBoxFixture.openAsync(mainProcess);
  await boxes.startAsync("confirm(\"Go on?\")");
  await boxes.expectBoxAsync(`${boxes.site} asks`, "Go on?");

  await TabDragFixture.tab(window, "document/notes.note/1").click();
  await boxes.expectAnswerAsync(false);
  await expect(boxes.box).toHaveCount(0);
  expect(await boxes.menus.readAsync("confirm(\"Still there?\")")).toBe(false);
  await TabDragFixture.tab(window, "document/pages.page/1").click();
  await expect(window.locator("webview").first()).toBeVisible();
  await expect(boxes.box).toHaveCount(0);
  await boxes.startAsync("confirm(\"And now?\")");
  await boxes.expectBoxAsync(`${boxes.site} asks`, "And now?");
  await boxes.pressAsync("OK");
  await boxes.expectAnswerAsync(true);
});

test("Reload, another address and closing the tab work while a box is open, also from a page that asks again and again, whose process goes on", async ({ mainProcess }) => {
  const window = mainProcess.window;
  await using boxes = await WebViewBoxFixture.openAsync(mainProcess);
  const process = await boxes.readProcessAsync();
  for (const way of ["reload", "address", "close"]) {
    await boxes.startAsync("for (let index = 0; index < 30; index++) confirm(`Go on ${index}?`); setInterval(() => confirm(\"And on?\"), 10)");
    await boxes.expectBoxAsync(`${boxes.site} asks`, "Go on 0?");
    if (way === "close") {
      await window.locator("[data-fixture-content=pages-view-0]").waitFor({ state: "attached" });
      await TabDragFixture.tab(window, "document/pages.page/1").click({ button: "middle" });
      await expect(window.locator("webview")).toHaveCount(0);
      await expect(boxes.box).toHaveCount(0);
      continue;
    }
    if (way === "reload")
      await boxes.reloadAsync();
    else
      await boxes.navigateAsync("/fields");
    await expect.poll(() => boxes.readLoadsAsync()).toEqual(way === "reload" ? ["/menus"] : ["/menus", "/fields"]);
    await expect(boxes.box).toHaveCount(0);
    expect(await boxes.readProcessAsync()).toBe(process);
  }
});

test("a page that refuses to be left at Reload or another address stays and still shows its boxes", async ({ mainProcess }) => {
  await using boxes = await WebViewBoxFixture.openAsync(mainProcess);
  await boxes.menus.readAsync("void (globalThis.onbeforeunload = event => event.preventDefault(), document.addEventListener(\"click\", () => { globalThis.isPressed = true; }))");
  await boxes.menus.clickAsync(110, 10, "left");
  await expect.poll(() => boxes.menus.readAsync("globalThis.isPressed === true")).toBe(true);
  for (const refusals of [["stays"], ["stays", "stays"]]) {
    if (refusals.length === 1)
      await boxes.reloadAsync();
    else
      await boxes.navigateAsync("/fields");
    await expect.poll(() => boxes.readLoadsAsync()).toEqual(refusals);
    await boxes.startAsync("confirm(\"Save anyway?\")");
    await boxes.expectBoxAsync(`${boxes.site} asks`, "Save anyway?");
    await boxes.pressAsync("OK");
    await boxes.expectAnswerAsync(true);
  }
  await boxes.menus.readAsync("void (globalThis.onbeforeunload = null)");
});

test("a page still shows its boxes after Back or Forward moved only its frame, to another document or within the same one", async ({ mainProcess }) => {
  await using boxes = await WebViewBoxFixture.openAsync(mainProcess);
  const first = `${boxes.menus.origin}/empty`;
  for (const next of [`${boxes.menus.origin}/fields`, `${first}#part`]) {
    await boxes.followFrameLinkAsync(next);
    for (const [action, address] of [["Back", first], ["Forward", next], ["Back", first]] as const) {
      await boxes.actAsync(action);
      await expect.poll(() => boxes.readFrameAddressAsync()).toBe(address);
      await expect.poll(() => boxes.isLoadingAsync()).toBe(false);
      await boxes.startAsync("confirm(\"Go on?\")");
      await boxes.expectBoxAsync(`${boxes.site} asks`, "Go on?");
      await boxes.pressAsync("OK");
      await boxes.expectAnswerAsync(true);
    }
  }
  expect(await boxes.readLoadsAsync()).toEqual([]);
});

test("a box closes its page's open menu and takes the keys at once", async ({ mainProcess }) => {
  await using boxes = await WebViewBoxFixture.openAsync(mainProcess);
  await boxes.menus.showAsync(200, 12);

  await boxes.startAsync("confirm(\"Go on?\")");
  await boxes.expectBoxAsync(`${boxes.site} asks`, "Go on?");
  await expect(boxes.menus.menu).toHaveCount(0);
  await expect(boxes.box.getByRole("button", { name: "OK", exact: true })).toBeFocused();
  await boxes.pressKeyAsync("Escape");
  await boxes.expectAnswerAsync(false);
});

test("a page in full screen leaves it before its box shows, and the person can press the box each time", async ({ mainProcess }) => {
  const window = mainProcess.window;
  await using boxes = await WebViewBoxFixture.openAsync(mainProcess);
  await boxes.menus.readAsync("void document.addEventListener(\"click\", () => void document.documentElement.requestFullscreen())");
  for (let round = 0; round < 5; round++) {
    await boxes.menus.clickAsync(110, 10, "left");
    await expect.poll(() => window.evaluate(() => document.fullscreenElement?.tagName ?? null)).toBe("WEBVIEW");
    await expect.poll(() => boxes.menus.readAsync("document.fullscreenElement !== null")).toBe(true);

    await boxes.startAsync("confirm(\"Go on?\")");
    await boxes.expectBoxAsync(`${boxes.site} asks`, "Go on?");
    await expect.poll(() => window.evaluate(() => document.fullscreenElement?.tagName ?? null)).toBeNull();
    await boxes.pressAsync("OK");
    await boxes.expectAnswerAsync(true);
    await expect.poll(() => boxes.menus.readAsync("document.fullscreenElement === null")).toBe(true);
  }
});

test("a pop-up's alert and confirm wait in the system's message box that names its site, its prompt fails, and its box ends when its tab goes to another page", async ({ mainProcess }) => {
  await using boxes = await WebViewBoxFixture.openAsync(mainProcess);
  await boxes.holdPopUpBoxesAsync();
  await boxes.openPopUpAsync();

  expect(await boxes.runInPopUpAsync("confirm(\"Now?\")")).toBe(true);
  expect(await boxes.runInPopUpAsync("new Promise(resolve => { resolve(prompt(\"Name?\")); }).catch(() => \"failed\")")).toBe("failed");
  await boxes.startInPopUpAsync("confirm(\"Go on?\")");
  await expect.poll(() => boxes.readPopUpBoxesAsync()).toEqual([`${boxes.site} asks: Now?`, `${boxes.site} asks: Go on?`]);
  await expect(boxes.box).toHaveCount(0);
  await boxes.navigateAsync("/fields");
  await boxes.expectAnswerAsync(false);

  expect(await boxes.readPopUpBoxesAsync()).toEqual([`${boxes.site} asks: Now?`, `${boxes.site} asks: Go on?`, "ended"]);
  await boxes.closePopUpAsync();
  expect(mainProcess.acceptFailures(/^main: \S+ Web view \d+ opened a pop-up for a page's popup request on the person's press$/)).toHaveLength(1);
});

test("Reload on the page of a sent form asks first, and sends the form again only after the person's yes", async ({ mainProcess }) => {
  const window = mainProcess.window;
  await using boxes = await WebViewBoxFixture.openAsync(mainProcess);
  const menus = boxes.menus;
  const question = `Send the form to ${boxes.site} again?`;
  const text = "This page came from a form you sent. If you load it again, the same data is sent again. That could place an order twice, for example.";
  await boxes.navigateAsync("/form");
  await expect.poll(() => boxes.readLoadsAsync()).toEqual(["/form"]);
  await expect.poll(() => menus.readAsync("document.title")).toBe("Form");
  await menus.readAsync("void document.forms[0].submit()");
  await expect.poll(() => boxes.readLoadsAsync()).toEqual(["/form", "/sent"]);
  await expect.poll(() => menus.readAsync("document.title")).toBe("Sent 1");
  await window.locator("[data-fixture-content=pages-content]").evaluate(t => t.style.height = "320px");
  await expect.poll(() => menus.readAsync("innerHeight")).toBe(320);

  await boxes.reloadAsync();
  await boxes.expectBoxAsync(question, text);
  await expect(boxes.box.getByRole("button", { name: "Cancel", exact: true })).toBeFocused();
  for (const scheme of ["light", "dark"] as const) {
    await MediaFixture.emulateAsync(window, { colorScheme: scheme });
    await expect.poll(() => window.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe(scheme);
    await mainProcess.checkpointAsync(`web-view-form-again-${scheme}`);
  }
  await boxes.pressAsync("Cancel");
  expect(menus.sent).toEqual(["note=ideas"]);
  expect(await menus.readAsync("document.title")).toBe("Sent 1");

  await boxes.reloadAsync();
  await boxes.expectBoxAsync(question, text);
  await boxes.pressAsync("Send again");
  await expect.poll(() => boxes.readLoadsAsync()).toEqual(["/form", "/sent", "/sent"]);
  await expect.poll(() => menus.readAsync("document.title")).toBe("Sent 2");
  expect(menus.sent).toEqual(["note=ideas", "note=ideas"]);

  await boxes.reloadAsync();
  await boxes.expectBoxAsync(question, text);
  await boxes.navigateAsync("/empty");
  await expect.poll(() => boxes.readLoadsAsync()).toEqual(["/form", "/sent", "/sent", "/empty"]);
  await expect(boxes.box).toHaveCount(0);
  await boxes.reloadAsync();
  await expect.poll(() => boxes.readLoadsAsync()).toEqual(["/form", "/sent", "/sent", "/empty", "/empty"]);
  await expect(boxes.box).toHaveCount(0);
  expect(menus.sent).toHaveLength(2);
});

test("Reload at the moment the load of a sent form fails asks first, and sends the form again only after the person's yes", async ({ mainProcess }) => {
  await using boxes = await WebViewBoxFixture.openAsync(mainProcess);
  await boxes.navigateAsync("/broken-form");
  await expect.poll(() => boxes.readLoadsAsync()).toEqual(["/broken-form"]);
  await expect.poll(() => boxes.menus.readAsync("document.title")).toBe("Broken form");
  await boxes.reloadOnceItsLoadFailsAsync("/broken");

  await boxes.menus.readAsync("void document.forms[0].submit()");

  await expect(boxes.box.getByRole("heading")).toHaveText(/^Send the form (?:to \S+ )?again\?$/u);
  expect(boxes.menus.sent).toEqual(["note=ideas"]);
  await expect.poll(() => mainProcess.failures.filter(t => /Failed to load URL: \S+\/broken with error: /u.test(t)).length).toBeGreaterThan(0);
  await boxes.pressAsync("Send again");
  await expect.poll(() => boxes.menus.readAsync("document.title")).toBe("Sent 2");
  expect(boxes.menus.sent).toEqual(["note=ideas", "note=ideas"]);
  mainProcess.acceptFailures(/Failed to load URL: \S+\/broken with error: |--trace-warnings/);
});

test("Reload on the page of a sent form asks first also while a link's page still loads, which it stops", async ({ mainProcess }) => {
  await using boxes = await WebViewBoxFixture.openAsync(mainProcess);
  await boxes.navigateAsync("/form");
  await expect.poll(() => boxes.readLoadsAsync()).toEqual(["/form"]);
  await expect.poll(() => boxes.menus.readAsync("document.title")).toBe("Form");
  await boxes.menus.readAsync("void document.forms[0].submit()");
  await expect.poll(() => boxes.readLoadsAsync()).toEqual(["/form", "/sent"]);
  await expect.poll(() => boxes.menus.readAsync("document.title")).toBe("Sent 1");
  await boxes.menus.readAsync("void (location.href = \"/held\")");
  await expect.poll(() => boxes.menus.heldCount).toBe(1);

  await boxes.reloadAsync();

  await expect(boxes.box.getByRole("heading")).toHaveText(`Send the form to ${boxes.site} again?`);
  expect(boxes.menus.sent).toEqual(["note=ideas"]);
  await boxes.pressAsync("Send again");
  await expect.poll(() => boxes.menus.readAsync("document.title")).toBe("Sent 2");
  expect(await boxes.readLoadsAsync()).toEqual(["/form", "/sent", "/sent"]);
});

test("a test's read of a page ends once the next page takes its place, and the next read reaches that page", async ({ mainProcess }) => {
  await using boxes = await WebViewBoxFixture.openAsync(mainProcess);
  await boxes.navigateAsync("/form");
  await expect.poll(() => boxes.menus.readAsync("document.title")).toBe("Form");

  let isPending = true;
  const unanswered = boxes.menus.readAsync("globalThis.isHeld = true; new Promise(() => undefined)").finally(() => { isPending = false; });
  await expect.poll(() => boxes.menus.readAsync("globalThis.isHeld ? location.pathname : null")).toBe("/form");
  expect(isPending).toBe(true);
  await boxes.navigateAsync("/empty");

  expect(await unanswered).toBeNull();
  await expect.poll(() => boxes.menus.readAsync("location.pathname")).toBe("/empty");
});

test("a test's read of a frame ends once the page removes that frame, and a read of the frame beside it goes on", async ({ mainProcess }) => {
  await using boxes = await WebViewBoxFixture.openAsync(mainProcess);
  const { menus } = boxes;
  const beside = `${menus.origin}/player`;
  const removed = `${menus.origin}/empty`;
  const held = "new Promise(resolve => { globalThis.answer = () => resolve(\"answered\"); })";
  for (const frame of [beside, removed])
    await expect.poll(() => menus.readAsync("document.readyState", frame)).toBe("complete");
  const pending = new Set([beside, removed]);
  const [besideRead, removedRead] = [beside, removed].map(t => menus.readAsync(held, t).finally(() => pending.delete(t)));
  for (const frame of [beside, removed])
    await expect.poll(() => menus.readAsync("typeof globalThis.answer", frame)).toBe("function");
  expect([...pending]).toEqual([beside, removed]);

  await menus.readAsync("document.querySelector(\"#other\").remove()");

  expect(await removedRead).toBeNull();
  expect([...pending]).toEqual([beside]);
  await menus.readAsync("globalThis.answer()", beside);
  expect(await besideRead).toBe("answered");
});
