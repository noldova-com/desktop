/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";

import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";
import { SettingsFixture } from "./fixtures/settings.fixture.ts";
import { TabDragFixture } from "./fixtures/tab-drag.fixture.ts";
import { WebViewMenuFixture } from "./fixtures/web-view-menu.fixture.ts";

test.describe("web view menus", () => {
  test("a right click tells the window what is there, its actions run on that page, and a page's own menu sends none", async ({ mainProcess }) => {
    await using menus = await WebViewMenuFixture.openAsync(mainProcess);
    const readField = (): Promise<unknown> => menus.readAsync("document.getElementById(\"field\").value");

    const link = await menus.askAsync(20, 10);
    expect(link.readString("link")).toMatch(/\/next$/u);
    expect(link.readString("linkText")).toBe("Next page");
    expect(link.readBoolean("isEditable")).toBe(false);
    expect(link.readStringArray("actions")).not.toContain("Inspect");
    expect(await menus.actAsync("Inspect")).toBe(false);

    const picture = await menus.askAsync(30, 50);
    expect([picture.readString("media"), picture.readStringArray("actions").includes("CopyImage")]).toEqual(["Image", true]);
    await mainProcess.application.evaluate(({ clipboard }) => clipboard.clear());
    expect(await menus.actAsync("CopyImage")).toBe(true);
    await expect.poll(() => mainProcess.application.evaluate(async ({ clipboard }) =>
      (await clipboard.read()).some(t => t.types.includes("image/png")))).toBe(true);

    await menus.pressAsync(115, 10);
    await expect.poll(() => menus.readAsync("globalThis.owned === true")).toBe(true);

    expect((await menus.askAsync(162, 12)).readBoolean("isEditable")).toBe(true);
    expect(await menus.actAsync("SelectAll")).toBe(true);
    const length = "document.getElementById(\"field\").selectionEnd - document.getElementById(\"field\").selectionStart";
    await expect.poll(() => menus.readAsync(length)).toBe(4);
    const selected = await menus.askAsync(162, 12);
    expect(selected.readString("selection")).toBe("size");
    expect(await menus.actAsync("Cut")).toBe(true);
    await expect.poll(readField).toBe(String.empty);
    expect((await menus.askAsync(162, 12)).readStringArray("actions")).toContain("Paste");
    expect(await menus.actAsync("Paste")).toBe(true);
    await expect.poll(readField).toBe("size");
    expect(await menus.readMenusAsync()).toHaveLength(5);
    await mainProcess.checkpointAsync("web-view-menu-pasted");
  });

  test("an edit runs only while the menu's own frame has the focus, so nothing changes in the window, in another view or in another site's frame", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await using menus = await WebViewMenuFixture.openAsync(mainProcess);
    const far = await menus.addFrameAsync(menus.otherOrigin);
    const readField = (): Promise<unknown> => menus.readAsync("document.getElementById(\"field\").value");
    const readPlain = "document.getElementById(\"plain\").value";
    const focusPlain = "document.getElementById(\"plain\").focus(); document.getElementById(\"plain\").select()";
    const refusedAsync = async (moveFocusAsync: () => Promise<void>): Promise<boolean[]> => {
      const answers: boolean[] = [];
      for (const action of ["Cut", "Delete", "Paste"]) {
        await menus.readAsync("document.getElementById(\"field\").focus(); document.getElementById(\"field\").select()");
        expect((await menus.askAsync(162, 12)).readStringArray("actions")).toContain(action);
        await moveFocusAsync();
        answers.push(await menus.actAsync(action));
      }
      return answers;
    };
    await mainProcess.application.evaluate(({ clipboard }) => clipboard.writeText("secret"));
    await PageBridgeFixture.payloadAsync(window, "pages.navigate", { view: 1, url: `${menus.origin}/fields` });
    await expect(window.locator("[data-fixture-content=pages-view-1]")).toHaveText("Fields");

    expect(await refusedAsync(() => menus.focusWindowAsync())).toEqual([false, false, false]);

    expect(await refusedAsync(async () => {
      await menus.focusWindowAsync();
      await window.evaluate(() => {
        const second = document.querySelectorAll<HTMLElement>("webview")[1];
        second?.style.setProperty("visibility", "visible", "important");
        second?.focus();
      });
      await menus.readAsync(focusPlain, null, 1);
      await expect.poll(() => menus.readFocusAsync(1)).toBe(`${menus.origin}/fields`);
    })).toEqual([false, false, false]);

    expect(await refusedAsync(async () => {
      await menus.focusWindowAsync();
      await window.evaluate(() => document.querySelector<HTMLElement>("webview")?.focus());
      await menus.readAsync(focusPlain, far);
      await expect.poll(() => menus.readFocusAsync()).toBe(far);
    })).toEqual([false, false, false]);

    expect(await menus.readWindowFieldAsync()).toBe("window");
    expect([await menus.readAsync(readPlain, null, 1), await menus.readAsync(readPlain, far), await readField()]).toEqual(["abcd", "abcd", "size"]);
    expect(await mainProcess.application.evaluate(({ clipboard }) => clipboard.readText())).toBe("secret");
  });

  test("after a click into a page, the Edit menu's Copy leaves alone the text still selected in a panel, until a click in the panel", async ({ mainProcess }) => {
    test.skip(process.platform === "darwin", "On macOS the menu bar's Copy is the system's own while a page has the focus.");
    const window = mainProcess.window;
    const copy = window.locator(".cdk-overlay-container nol-menu.nol-place-menu").getByRole("menuitem", { name: "Copy", exact: true });
    const list = window.locator("[data-fixture-content=notes-list]");
    const openEditAsync = (): Promise<void> => window.locator("nol-menu-bar").getByRole("menuitem", { name: "Edit", exact: true }).click();
    await using menus = await WebViewMenuFixture.openAsync(mainProcess);
    await mainProcess.application.evaluate(({ clipboard }) => clipboard.writeText("kept"));
    await menus.focusWindowAsync();
    await window.evaluate(() => document.querySelector<HTMLElement>("#window-field")?.blur());
    await list.selectText();
    await openEditAsync();
    await expect(copy).toBeVisible();
    await expect(copy).not.toHaveAttribute("aria-disabled", "true");
    await window.keyboard.press("Escape");
    await expect(copy).toHaveCount(0);

    await menus.clickAsync(100, 70, "left");
    await expect.poll(() => menus.readFocusAsync()).toBe(`${menus.origin}/menus`);
    expect(await window.evaluate(() => getSelection()?.toString())).toBe("The notes list");
    for (let opening = 0; opening < 2; opening++) {
      await openEditAsync();
      await expect(copy).toHaveAttribute("aria-disabled", "true");
      await copy.click({ force: true });
      await window.keyboard.press("Escape");
      await expect(copy).toHaveCount(0);
    }

    expect(await mainProcess.application.evaluate(({ clipboard }) => clipboard.readText())).toBe("kept");

    await list.click();
    await list.selectText();
    await openEditAsync();
    await expect(copy).not.toHaveAttribute("aria-disabled", "true");
    await copy.click();
    await expect.poll(() => mainProcess.application.evaluate(({ clipboard }) => clipboard.readText())).toBe("The notes list");
  });

  test("once the window gives the focus back to the view, an edit reaches the menu's field and its selection, in the page and in a frame of its own or another site", async ({ mainProcess }) => {
    await using menus = await WebViewMenuFixture.openAsync(mainProcess);
    await mainProcess.application.evaluate(({ clipboard }) => clipboard.writeText("XY"));
    const plain = "document.getElementById(\"plain\")";
    const rich = "document.getElementById(\"rich\")";

    await menus.askAsync(162, 12);
    await menus.readAsync("document.getElementById(\"field\").setSelectionRange(1, 3)");
    await menus.focusWindowAsync();
    expect(await menus.giveFocusAndActAsync("Paste")).toBe(true);
    await expect.poll(() => menus.readAsync("document.getElementById(\"field\").value")).toBe("sXYe");

    for (const origin of [menus.origin, menus.otherOrigin])
      for (const [select, read, y] of [
        [`${plain}.setSelectionRange(1, 3)`, `${plain}.value`, 12],
        [`getSelection().setBaseAndExtent(${rich}.firstChild.firstChild, 1, ${rich}.firstChild.firstChild, 3)`, `${rich}.textContent`, 36]
      ] as const) {
        const frame = await menus.addFrameAsync(origin);
        await expect(async () => {
          const menu = await menus.askAsync(12, y, true);
          expect([menu.readString("frame"), menu.readBoolean("isEditable")]).toEqual([frame, true]);
        }).toPass({ timeout: 20000 });
        await menus.readAsync(select, frame);
        await menus.focusWindowAsync();

        expect([origin, y, await menus.giveFocusAndActAsync("Paste")]).toEqual([origin, y, true]);

        await expect.poll(() => menus.readAsync(read, frame)).toBe("aXYd");
        expect(await menus.readWindowFieldAsync()).toBe("window");
      }
  });

  test("in a frame, an edit reaches only what the menu opened on, and nothing in a shadow root or in design mode", async ({ mainProcess }) => {
    await using menus = await WebViewMenuFixture.openAsync(mainProcess);
    const clipboardAsync = (): Promise<string> => mainProcess.application.evaluate(async ({ clipboard }) => (await clipboard.readText()).trim());
    const writeAsync = (text: string): Promise<void> => mainProcess.application.evaluate(({ clipboard }, value) => clipboard.writeText(value), text);
    const askInAsync = async (frame: string, x: number, y: number, select: string, isEditable: boolean): Promise<JsonReader> => {
      let menu = JsonReader.fromValue({});
      await expect(async () => {
        await menus.readAsync(select, frame);
        menu = await menus.askAsync(x, y, true);
        expect([menu.readString("frame"), menu.readBoolean("isEditable")]).toEqual([frame, isEditable]);
      }).toPass({ timeout: 20000 });
      return menu;
    };
    const place = (id: string): string => `document.getElementById("${id}")`;

    for (const origin of [menus.origin, menus.otherOrigin]) {
      const mixed = await menus.addFrameAsync(origin, "/mixed");
      await writeAsync("secret");
      const text = await askInAsync(mixed, 55, 12, `getSelection().setBaseAndExtent(${place("line")}, 0, ${place("words")}.firstChild, 5)`, false);
      expect(text.readString("selection").trim()).toBe("words");
      await menus.focusWindowAsync();
      expect([origin, await menus.giveFocusAndActAsync("Copy")]).toEqual([origin, true]);
      await expect.poll(clipboardAsync).toMatch(/words$/u);

      await writeAsync("XY");
      await askInAsync(mixed, 90, 36, "getSelection().removeAllRanges()", true);
      await menus.readAsync(`getSelection().setBaseAndExtent(${place("edge")}, 1, ${place("edge")}, 1)`, mixed);
      await menus.focusWindowAsync();
      expect([origin, await menus.giveFocusAndActAsync("Paste")]).toEqual([origin, true]);
      await expect.poll(() => menus.readAsync(`${place("edge")}.textContent`, mixed)).toBe("abXY");
      expect(await menus.readAsync(`${place("inner")}.value`, mixed)).toBe("zz");

      await askInAsync(mixed, 45, 60, "getSelection().removeAllRanges()", true);
      await menus.focusWindowAsync();
      expect([origin, await menus.giveFocusAndActAsync("Paste")]).toEqual([origin, false]);
      expect(await menus.readAsync(`${place("shade")}.textContent + ${place("host")}.shadowRoot.querySelector("input").value`, mixed)).toBe("cdzz");

      for (const [page, hasRun, left] of [["/design", false, "abcd"], ["/body", true, "aXYd"]] as const) {
        const frame = await menus.addFrameAsync(origin, page);
        await askInAsync(frame, 100, 12, "getSelection().removeAllRanges()", true);
        await menus.readAsync("getSelection().setBaseAndExtent(document.body.firstChild, 1, document.body.firstChild, 3)", frame);
        await menus.focusWindowAsync();
        expect([origin, page, await menus.giveFocusAndActAsync("Paste")]).toEqual([origin, page, hasRun]);
        await expect.poll(() => menus.readAsync("document.body.textContent", frame)).toBe(left);
      }
    }
  });

  test("in a frame, an edit never reaches an earlier menu's field, nor one that became read-only, disabled or a password field", async ({ mainProcess }) => {
    await using menus = await WebViewMenuFixture.openAsync(mainProcess);
    await mainProcess.application.evaluate(({ clipboard }) => clipboard.writeText("XY"));
    const plain = "document.getElementById(\"plain\")";
    const readBoth = `[${plain}.value, document.getElementById("rich").textContent].join()`;
    const askFieldAsync = async (frame: string, y: number): Promise<void> => {
      await expect(async () => {
        const menu = await menus.askAsync(12, y, true);
        expect([menu.readString("frame"), menu.readBoolean("isEditable")]).toEqual([frame, true]);
      }).toPass({ timeout: 20000 });
    };

    for (const change of ["readOnly = true", "disabled = true", "type = \"password\""]) {
      const frame = await menus.addFrameAsync(menus.origin);
      await askFieldAsync(frame, 12);
      await menus.readAsync(`${plain}.${change}`, frame);
      await menus.focusWindowAsync();
      expect([change, await menus.giveFocusAndActAsync("Paste")]).toEqual([change, false]);
      expect([change, await menus.readAsync(readBoth, frame)]).toEqual([change, "abcd,abcd"]);
    }

    const frame = await menus.addFrameAsync(menus.otherOrigin);
    await askFieldAsync(frame, 12);
    await menus.readAsync(`void Object.defineProperty(document, "activeElement", { configurable: true, get() {
      delete document.activeElement;
      for (const end = Date.now() + 1500; Date.now() < end;);
      globalThis.wasSlow = true;
      return document.activeElement;
    } })`, frame);
    expect((await menus.askAsync(12, 36, true)).readBoolean("isEditable")).toBe(true);
    await expect.poll(() => menus.readAsync("globalThis.wasSlow === true", frame)).toBe(true);
    await menus.focusWindowAsync();
    expect(await menus.giveFocusAndActAsync("Paste")).toBe(false);
    expect(await menus.readAsync(readBoth, frame)).toBe("abcd,abcd");
  });

  test("a frame too busy to answer within a second edits nothing, and leaves the focus alone once it gets to it", async ({ mainProcess }) => {
    await using menus = await WebViewMenuFixture.openAsync(mainProcess);
    await mainProcess.application.evaluate(({ clipboard }) => clipboard.writeText("XY"));

    for (const origin of [menus.origin, menus.otherOrigin]) {
      const frame = await menus.addFrameAsync(origin);
      await expect(async () => {
        const menu = await menus.askAsync(12, 12, true);
        expect([menu.readString("frame"), menu.readBoolean("isEditable")]).toEqual([frame, true]);
      }).toPass({ timeout: 20000 });
      await menus.showAsync(12, 12);
      expect(await menus.readAsync("document.activeElement.id", frame)).toBe("plain");
      await menus.focusWindowAsync();
      await menus.keepBusyAsync(frame);

      expect([origin, await menus.giveFocusAndActAsync("Paste")]).toEqual([origin, false]);

      menus.release();
      expect(await menus.readAsync("globalThis.releasedWith", frame)).toBe(200);
      expect(await menus.readAsync("[document.activeElement.localName, document.getElementById(\"plain\").value].join()", frame)).toBe("body,abcd");
      expect(await menus.readFocusAsync()).toBe(`${menus.origin}/menus`);
    }
  });

  test("a view's field suggests words for a misspelled one, one of them replaces it, and turning spelling off ends that", async ({ mainProcess }) => {
    const firstCheck = process.platform === "win32" ? 60000 : 20000;
    test.setTimeout(firstCheck * 2 + 60000);
    const window = mainProcess.window;
    await using menus = await WebViewMenuFixture.openAsync(mainProcess);
    const typeWordAsync = async (): Promise<void> => {
      await menus.readAsync("document.getElementById(\"field\").focus(); document.getElementById(\"field\").select()");
      await menus.typeAsync("wrold ");
    };
    let suggestion = String.empty;
    await expect(async () => {
      await typeWordAsync();
      const menu = await menus.askAsync(162, 12);
      expect(menu.toJson()).toMatchObject({ word: "wrold" });
      expect(menu.readStringArray("actions")).toEqual(expect.arrayContaining(["ReplaceMisspelling", "AddToDictionary"]));
      suggestion = menu.readStringArray("suggestions")[0] ?? String.empty;
    }).toPass({ timeout: firstCheck });

    await menus.focusWindowAsync();
    expect(await menus.actAsync("ReplaceMisspelling", suggestion)).toBe(false);
    await menus.askAsync(162, 12);
    await menus.focusWindowAsync();
    expect(await menus.giveFocusAndActAsync("ReplaceMisspelling", suggestion)).toBe(true);
    await expect.poll(() => menus.readAsync("document.getElementById(\"field\").value")).toBe(`${suggestion} `);

    await SettingsFixture.openPageAsync(window, "Appearance");
    const underline = window.getByRole("checkbox", { name: /Underline misspelled words/ });
    await underline.click();
    await expect(underline).not.toBeChecked();
    await TabDragFixture.tab(window, "document/pages.page/1").click();
    await expect(async () => {
      await typeWordAsync();
      const menu = await menus.askAsync(162, 12);
      expect(menu.readBoolean("isEditable")).toBe(true);
      expect(menu.toJson()).not.toHaveProperty("word");
      expect(menu.readStringArray("actions")).not.toContain("ReplaceMisspelling");
    }).toPass({ timeout: 20000 });
  });

  test("a menu on a password field tells neither its text nor its spelling, even once the page shows the text", async ({ mainProcess }) => {
    await using menus = await WebViewMenuFixture.openAsync(mainProcess);
    const firstCheck = process.platform === "win32" ? 60000 : 20000;
    test.setTimeout(firstCheck + 60000);
    const typed = "wrold ";
    const fillAsync = async (change: string = String.empty): Promise<void> => {
      await menus.readAsync(`(() => { const field = document.getElementById("field"); ${change}; field.focus(); field.select(); })()`);
      await menus.typeAsync(typed);
    };
    const askSelectedAsync = async (): Promise<JsonReader> => {
      await menus.readAsync("document.getElementById(\"field\").select()");
      return await menus.askAsync(162, 12);
    };

    await expect(async () => {
      await fillAsync();
      expect((await menus.askAsync(162, 12)).toJson()).toMatchObject({ isEditable: true, word: "wrold" });
    }).toPass({ timeout: firstCheck });
    await fillAsync("field.type = \"password\"");
    const secret = [await menus.askAsync(162, 12), await askSelectedAsync()];
    const beside = await menus.askAsync(30, 50);
    await fillAsync("field.type = \"text\"; field.spellcheck = true");
    const shown = [await menus.askAsync(162, 12), await menus.askAsync(162, 12), await askSelectedAsync()];

    expect(await menus.readAsync("document.getElementById(\"field\").value")).toBe(typed);
    for (const menu of [...secret, ...shown]) {
      expect(menu.toJson()).toMatchObject({ isEditable: true, selection: "", linkText: "", suggestions: [] });
      expect(menu.toJson()).not.toHaveProperty("word");
      expect(menu.readStringArray("actions")).not.toContain("AddToDictionary");
    }
    expect(beside.readString("media")).toBe("Image");
    expect(JSON.stringify([...secret, beside, ...shown].map(t => t.toJson()))).not.toMatch(/wrold|\u2022/u);
  });

  test("a menu ends when its frame loads again, is replaced or navigates within itself, and not when another frame navigates", async ({ mainProcess }) => {
    await using menus = await WebViewMenuFixture.openAsync(mainProcess);
    const player = "document.querySelector(\"iframe\").contentWindow";
    const other = "document.getElementById(\"other\").contentWindow";
    const isReady = (frame: string): Promise<unknown> =>
      menus.readAsync(`${frame}.isOld !== true && ${frame}.location.href !== "about:blank" && ${frame}.document.readyState === "complete"`
        + ` && (${frame}.document.querySelector("audio")?.readyState ?? 1) > 0`);

    for (const [frame, change, isKept] of [
      [player, `${player}.location.reload()`, false],
      [player, "const old = document.querySelector(\"iframe\"); const next = old.cloneNode(); old.replaceWith(next)", false],
      [player, `${player}.history.pushState(null, "", "#next"); ${player}.isOld = false`, false],
      [other, `${other}.location.reload()`, true],
      [other, `${other}.location.href = "/player"`, true]
    ] as const) {
      const menu = await menus.askAsync(170, 51);
      expect(menu.readStringArray("actions")).toContain("MuteMedia");
      await menus.readAsync(`(() => { ${frame}.isOld = true; ${change}; })()`);
      await expect.poll(() => isReady(frame)).toBe(true);

      expect([change, await menus.actAsync("MuteMedia")]).toEqual([change, isKept]);

      expect(await menus.readAsync(`${player}.document.querySelector("audio").muted`)).toBe(isKept);
      await menus.readAsync(`${player}.document.querySelector("audio").muted = false`);
    }
  });

  test("a menu on a sound in a frame of the same origin plays, mutes and loops it in a zoomed page", async ({ mainProcess }) => {
    await using menus = await WebViewMenuFixture.openAsync(mainProcess);
    await menus.zoomAsync(1.25);
    await expect.poll(() => menus.readAsync("devicePixelRatio")).toBeGreaterThan(1.2);
    const readPlayer = (name: string): Promise<unknown> =>
      menus.readAsync(`document.querySelector("iframe").contentDocument.querySelector("audio").${name}`);

    for (const [action, opposite, property, value] of [
      ["LoopMedia", "StopLoopingMedia", "loop", true], ["StopLoopingMedia", "LoopMedia", "loop", false],
      ["MuteMedia", "UnmuteMedia", "muted", true], ["UnmuteMedia", "MuteMedia", "muted", false],
      ["PlayMedia", "PauseMedia", "paused", false], ["PauseMedia", "PlayMedia", "paused", true]
    ] as const) {
      const menu = await menus.askAsync(200, 56);
      const actions = menu.readStringArray("actions");
      expect([menu.readString("media"), actions.includes(action), actions.includes(opposite)]).toEqual(["Audio", true, false]);
      expect(menu.readString("frame")).toMatch(/\/player$/u);

      expect(await menus.actAsync(action)).toBe(true);

      await expect.poll(() => readPlayer(property)).toBe(value);
    }
  });
});
