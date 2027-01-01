/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";

import { CliFixture } from "./fixtures/cli.fixture.ts";
import { ClockWorkFixture } from "./fixtures/clock-work.fixture.ts";
import { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { MediaFixture } from "./fixtures/media.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";
import { TabContentFixture } from "./fixtures/tab-content.fixture.ts";
import { TrayFixture } from "./fixtures/tray.fixture.ts";

const quitNow = /^main: \S+ The person chose to quit now, so the runtime is ended without waiting for its work\.$|^main: \S+ The window's page didn't show why it isn't closed yet within 1 s, so a message box shows it\.$/;
const endedScript = /^renderer: An unknown exception occurred in the isolated context, an error occurred but a valid exception was not thrown\.$/;
const endedRuntime = /RuntimeRequestException: The runtime did not answer desktop\.\w+ in time\.|^main: Window error:     at |^main: \S+ The window closed without saving its bounds, because the runtime could not be reached; |^main: \S+ The runtime \d+ held the data directory but did not stop or answer, so it and the processes it started were ended\.$/;

async function quitAsync(mainProcess: MainProcessFixture): Promise<void> {
  await mainProcess.application.evaluate(({ app }) => app.quit());
}

async function quitFromDockAsync(mainProcess: MainProcessFixture): Promise<void> {
  const script = "function run(argv) { ObjC.import(\"AppKit\"); return $.NSRunningApplication.runningApplicationWithProcessIdentifier(Number(argv[0])).terminate; }";
  const { stdout } = await promisify(execFile)("/usr/bin/osascript", ["-l", "JavaScript", "-e", script, String(mainProcess.application.process().pid)], { timeout: 10_000 });
  expect(stdout.trim()).toBe("true");
}

async function waitForExitAsync(mainProcess: MainProcessFixture): Promise<number | null> {
  const child = mainProcess.application.process();
  return await new Promise<number | null>(resolve => {
    if (!Object.isNull(child.exitCode))
      resolve(child.exitCode);
    else
      child.once("exit", resolve);
  });
}

async function waitForCloseAsync(mainProcess: MainProcessFixture): Promise<number | null> {
  return await new Promise<number | null>(resolve => mainProcess.application.process().once("close", resolve));
}

test.describe("quitting on macOS while the system doesn't answer a closed folder watch", () => {
  test.skip(process.platform !== "darwin", "Only on macOS does closing a folder watch wait for the system.");

  test("quits all the same", async ({ mainProcess }) => {
    await expect(mainProcess.window.locator("nol-tab[data-tab-key=\"document/notes.note/2\"]")).toBeVisible();
    await mainProcess.application.evaluate(() => {
      const watcher = process.getBuiltinModule("node:fs").watch(process.execPath, { persistent: false });
      watcher.close();
      Object.assign(Object.getPrototypeOf(watcher), {
        close: () => {
          Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0);
        }
      });
    });

    expect(await mainProcess.closeAsync()).toBe(0);
  });
});

test.describe("stopping every process of the app at once on Linux, as at logout", () => {
  const graphicsLost = /^main: \S+ Chromium's GPU process can't start any more, as when the system stops every process of the app at once, so the app quits\.$/;
  const savesToEndedPage = /^main: (?:\(node:\d+\) electron: Error sending from webContents: Render frame was disposed before WebFrameMain could be accessed|\(Use `\S+ --trace-warnings )/;
  test.skip(process.platform !== "linux", "Only Linux starts Chromium's processes from one that such a stop ends too.");

  for (const signal of ["SIGTERM", "SIGHUP"] as const)
    test(`${signal} to the app's process group ends it as a quit does, with the runtime`, async ({ mainProcess }) => {
      await expect(mainProcess.window.locator("nol-tab[data-tab-key=\"document/notes.note/2\"]")).toBeVisible();
      const runtime = await mainProcess.readRuntimeProcessIdAsync() ?? 0;
      const group = mainProcess.application.process().pid ?? 0;
      expect(MainProcessFixture.isAlive(runtime)).toBe(true);
      expect(group).toBeGreaterThan(1);
      const closed = waitForCloseAsync(mainProcess);

      process.kill(-group, signal);

      expect(await closed).toBe(0);
      await expect.poll(() => MainProcessFixture.isAlive(runtime), { timeout: 30_000 }).toBe(false);
      expect(mainProcess.acceptFailures(graphicsLost)).toHaveLength(1);
      mainProcess.acceptFailures(savesToEndedPage);
    });
});

test.describe("quitting while a module works", () => {
  const startProgramAsync = async (dataDirectory: string): Promise<number[]> => {
    const started = JsonReader.parse(await CliFixture.runAsync("run", "clock.startProgram", "--json", "--data-dir", dataDirectory));
    return [started.readInteger("processId"), started.readInteger("childProcessId")];
  };

  test("asks before quitting, stays open when the person cancels and quits once the work they waited for finishes @smoke", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await expect(window.locator("nol-tab[data-tab-key=\"document/notes.note/2\"]")).toBeVisible();
    await ClockWorkFixture.beginAsync(mainProcess);
    const asking = window.getByRole("dialog", { name: "Work is still running" });

    await quitAsync(mainProcess);
    await expect(asking).toBeVisible();
    await expect(asking.getByRole("listitem")).toHaveText([ClockWorkFixture.WORK]);
    await expect(asking.getByRole("button", { name: "Wait, then quit" })).toBeFocused();
    await expect(asking.locator(".nol-dialog-actions").getByRole("button")).toHaveText(["Cancel", "Stop the work and quit", "Wait, then quit"]);
    await expect(asking.getByRole("button", { name: "Close", exact: true })).toBeVisible();
    const box = await window.locator("nol-dialog").boundingBox();
    expect(Math.round(box?.width ?? 0)).toBe(440);
    expect(await window.locator(".nol-dialog-backdrop").evaluate(t => getComputedStyle(t).backgroundColor)).toBe("rgba(0, 0, 0, 0.5)");
    await mainProcess.checkpointAsync("quit-asking");
    await window.keyboard.press("Escape");
    await expect(asking).toHaveCount(0);
    expect(await mainProcess.isVisibleAsync()).toBe(true);

    await quitAsync(mainProcess);
    await asking.getByRole("button", { name: "Wait, then quit" }).click();
    const waiting = window.getByRole("dialog", { name: "Waiting for the work to finish" });
    await expect(waiting).toBeVisible();
    await expect(waiting.getByRole("button", { name: "Cancel" })).toBeFocused();
    await expect(waiting.locator(".nol-dialog-actions").getByRole("button")).toHaveText(["Cancel", "Stop the work and quit"]);
    await expect(waiting.getByRole("button", { name: "Close", exact: true })).toBeVisible();
    await mainProcess.checkpointAsync("quit-waiting");
    const exited = waitForExitAsync(mainProcess);
    await ClockWorkFixture.finishAsync(mainProcess.dataDirectory);

    expect(await exited).toBe(0);
    expect(existsSync(path.join(mainProcess.dataDirectory, "work", "clock", "stopped"))).toBe(false);
  });

  test("closing the last window while it asks about the work cancels the quit, and the window and the work stay", async ({ mainProcess }) => {
    test.skip(process.platform === "darwin", "The app keeps running without a window on macOS, so the window closes.");
    const window = mainProcess.window;
    await expect(window.locator("nol-tab[data-tab-key=\"document/notes.note/2\"]")).toBeVisible();
    await TrayFixture.turnOffAsync(mainProcess);
    await ClockWorkFixture.beginAsync(mainProcess);
    const asking = window.getByRole("dialog", { name: "Work is still running" });
    const closeAsync = (): Promise<void> => mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close());
    const quits = await mainProcess.application.evaluateHandle(({ app }) => {
      const times: number[] = [];
      app.on("before-quit", () => times.push(Date.now()));
      return times;
    });

    await closeAsync();
    await expect(asking).toBeVisible();
    await closeAsync();
    await expect(asking).toHaveCount(0);
    expect(await quits.evaluate(t => t.length), "the close that cancels the quit doesn't start another").toBe(1);
    expect(await mainProcess.isVisibleAsync()).toBe(true);
    expect(await ClockWorkFixture.readAsync(mainProcess.dataDirectory)).toEqual([ClockWorkFixture.WORK]);

    await closeAsync();
    await expect(asking).toBeVisible();
    const exited = waitForExitAsync(mainProcess);
    await asking.getByRole("button", { name: "Stop the work and quit" }).click();
    expect(await exited).toBe(0);
  });

  test("File ends with Exit on Windows, and with Quit and Ctrl+Q on Linux, each asking about the work as the app's own Quit does", async ({ mainProcess }) => {
    test.skip(process.platform === "darwin", "macOS keeps Quit in the app's menu.");
    const window = mainProcess.window;
    const isLinux = process.platform === "linux";
    await expect(window.locator("nol-tab[data-tab-key=\"document/notes.note/2\"]")).toBeVisible();
    await ClockWorkFixture.beginAsync(mainProcess);
    const asking = window.getByRole("dialog", { name: "Work is still running" });

    await window.locator("nol-menu-bar").getByRole("menuitem", { name: "File" }).click();
    const row = window.locator(".cdk-overlay-container nol-menu[data-place=\"desktop.file\"] button[nol-menu-item]").last();
    await expect(row).toHaveAttribute("data-command", "desktop.quit");
    await expect(row).toContainText(isLinux ? "Quit" : "Exit");
    await expect(row.locator(".nol-menu-item-shortcut")).toHaveText(isLinux ? ["Ctrl+Q"] : []);
    await mainProcess.checkpointAsync("file-menu");
    await row.click();
    await expect(asking).toBeVisible();
    await window.keyboard.press("Escape");
    await expect(asking).toHaveCount(0);

    if (isLinux) {
      await window.keyboard.press("Control+KeyQ");
      await expect(asking).toBeVisible();
      await window.keyboard.press("Escape");
      await expect(asking).toHaveCount(0);
    }
    expect(await mainProcess.isVisibleAsync()).toBe(true);
    await ClockWorkFixture.finishAsync(mainProcess.dataDirectory);
    await expect.poll(() => ClockWorkFixture.readAsync(mainProcess.dataDirectory), { timeout: ClockWorkFixture.TIMEOUT, intervals: [ClockWorkFixture.INTERVAL] }).toEqual([]);
  });

  test("keeps the focus in the question on F10 or a lone Alt with the window behind it inert, and F10 reaches the menus again once the person cancels", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const content = window.locator("nol-window");
    await expect(window.locator("nol-tab[data-tab-key=\"document/notes.note/2\"]")).toBeVisible();
    await ClockWorkFixture.beginAsync(mainProcess);
    const asking = window.getByRole("dialog", { name: "Work is still running" });
    const wait = asking.getByRole("button", { name: "Wait, then quit" });

    await quitAsync(mainProcess);
    await expect(wait).toBeFocused();
    await window.keyboard.press("F10");
    await expect(wait).toBeFocused();
    await window.keyboard.press("Alt");
    await expect(wait).toBeFocused();
    expect(await content.evaluate(t => [t instanceof HTMLElement ? t.inert : null, t.getAttribute("aria-hidden")])).toEqual([true, "true"]);
    await window.keyboard.press("Tab");
    await expect(asking.getByRole("button", { name: "Close", exact: true })).toBeFocused();
    await window.keyboard.press("Shift+Tab");
    await expect(wait).toBeFocused();
    await window.keyboard.press("Escape");
    await expect(asking).toHaveCount(0);

    expect(await content.evaluate(t => [t instanceof HTMLElement ? t.inert : null, t.getAttribute("aria-hidden")])).toEqual([false, null]);
    if (process.platform !== "darwin") {
      await window.keyboard.press("F10");
      await expect(window.locator("nol-menu-bar").getByRole("menuitem").first()).toBeFocused();
    }
    await ClockWorkFixture.finishAsync(mainProcess.dataDirectory);
    await expect.poll(() => ClockWorkFixture.readAsync(mainProcess.dataDirectory), { timeout: ClockWorkFixture.TIMEOUT, intervals: [ClockWorkFixture.INTERVAL] }).toEqual([]);
  });

  test("paints the question's body in the dialog's text color at full opacity as it opens, without a pointer move, in light and in dark mode", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await expect(window.locator("nol-tab[data-tab-key=\"document/notes.note/2\"]")).toBeVisible();
    await ClockWorkFixture.beginAsync(mainProcess);
    const asking = window.getByRole("dialog", { name: "Work is still running" });

    for (const scheme of ["light", "dark"] as const) {
      await MediaFixture.emulateAsync(window, { colorScheme: scheme });
      await expect.poll(() => window.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe(scheme);
      await quitAsync(mainProcess);
      await expect(asking).toBeVisible();
      await expect(asking.locator(".nol-quit-text")).toHaveText(["Noldova Desktop Sample is still working on:", "Wait for it to finish, or stop it now."]);

      const painted = await asking.locator("nol-dialog").evaluate(dialog => {
        const lines = [...dialog.querySelectorAll<HTMLElement>(".nol-quit-text, .nol-quit-list li")];
        const opacity = (element: HTMLElement): number => {
          let value = 1;
          for (let node: HTMLElement | null = element; node !== null; node = node.parentElement)
            value *= Number(getComputedStyle(node).opacity);
          return value;
        };
        return { dialog: getComputedStyle(dialog).color, colors: [...new Set(lines.map(t => getComputedStyle(t).color))], opacities: [...new Set(lines.map(opacity))] };
      });
      expect(painted.dialog).not.toBe("rgba(0, 0, 0, 0)");
      expect(painted.colors).toEqual([painted.dialog]);
      expect(painted.opacities).toEqual([1]);
      await mainProcess.checkpointAsync(`quit-asking-${scheme}`);
      await window.keyboard.press("Escape");
      await expect(asking).toHaveCount(0);
    }
    await ClockWorkFixture.finishAsync(mainProcess.dataDirectory);
    await expect.poll(() => ClockWorkFixture.readAsync(mainProcess.dataDirectory), { timeout: ClockWorkFixture.TIMEOUT, intervals: [ClockWorkFixture.INTERVAL] }).toEqual([]);
  });

  test("quits from the command line as its Quit does, which says Noldova Desktop Sample stayed open when the person cancels and that it quit once the work they waited for finishes", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await expect(window.locator("nol-tab[data-tab-key=\"document/notes.note/2\"]")).toBeVisible();
    await ClockWorkFixture.beginAsync(mainProcess);
    const asking = window.getByRole("dialog", { name: "Work is still running" });

    const cancelled = CliFixture.runToEndAsync("quit", "--data-dir", mainProcess.dataDirectory);
    await expect(asking).toBeVisible();
    await window.keyboard.press("Escape");
    expect(await cancelled).toEqual({ code: 6, output: String.empty, error: "Noldova Desktop Sample stayed open: it was kept open while work was in progress.\n" });
    expect(await mainProcess.isVisibleAsync()).toBe(true);

    const quitting = CliFixture.runToEndAsync("quit", "--json", "--data-dir", mainProcess.dataDirectory);
    await asking.getByRole("button", { name: "Wait, then quit" }).click();
    const exited = waitForExitAsync(mainProcess);
    await ClockWorkFixture.finishAsync(mainProcess.dataDirectory);

    expect(await exited).toBe(0);
    expect(await quitting).toEqual({ code: 0, output: "{\"outcome\":\"Quit\"}\n", error: String.empty });
  });

  test("stops the work and quits when the person chooses to, and the runtime stops with it and ends the programs its modules run @smoke", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await expect(window.locator("nol-tab[data-tab-key=\"document/notes.note/2\"]")).toBeVisible();
    const programs = await startProgramAsync(mainProcess.dataDirectory);
    expect(programs.every(t => MainProcessFixture.isAlive(t))).toBe(true);
    await ClockWorkFixture.beginAsync(mainProcess);
    const runtime = await mainProcess.readRuntimeProcessIdAsync() ?? 0;

    await quitAsync(mainProcess);
    const exited = waitForExitAsync(mainProcess);
    await window.getByRole("dialog", { name: "Work is still running" }).getByRole("button", { name: "Stop the work and quit" }).click();

    expect(await exited).toBe(0);
    await expect.poll(() => MainProcessFixture.isAlive(runtime), { timeout: 30_000 }).toBe(false);
    await expect.poll(() => programs.filter(t => MainProcessFixture.isAlive(t)), { timeout: 5_000 }).toEqual([]);
    expect(existsSync(path.join(mainProcess.dataDirectory, "work", "clock", "stopped"))).toBe(true);
    expect(await readFile(path.join(mainProcess.dataDirectory, "logs", "runtime.log"), "utf8")).toContain("clock: The clock began counting.\n");
  });
});

test.describe("quitting while the runtime doesn't answer", () => {
  const limit = "a timing lower bound: the person is told only once the quit or the close has taken 2 s; a busy machine only lengthens it";
  const thawedFile = (mainProcess: MainProcessFixture): string => path.join(mainProcess.dataDirectory, "thawed");
  const freezeAsync = async (mainProcess: MainProcessFixture): Promise<void> => {
    await expect(mainProcess.window.locator("nol-tab[data-tab-key=\"document/notes.note/2\"]")).toBeVisible();
    await PageBridgeFixture.payloadAsync(mainProcess.window, "clock.time", null);
    await PageBridgeFixture.evaluateAsync(mainProcess.window, (t, file) => {
      void t.request("clock.freeze", file);
    }, thawedFile(mainProcess));
  };
  const clickMenuQuitAsync = async (mainProcess: MainProcessFixture): Promise<void> => {
    if (process.platform === "darwin") {
      const role = await mainProcess.application.evaluate(({ Menu }) => {
        const quit = Menu.getApplicationMenu()?.items[0]?.submenu?.items.at(-1);
        Menu.sendActionToFirstResponder("terminate:");
        return quit?.role;
      });
      expect(role).toBe("quit");
      return;
    }
    await mainProcess.window.locator("nol-menu-bar").getByRole("menuitem", { name: "File" }).click();
    await mainProcess.window.locator(".cdk-overlay-container nol-menu[data-place=\"desktop.file\"] button[nol-menu-item]").last().click();
  };

  for (const [way, quitFromAsync] of [["system", quitAsync], ["menu", clickMenuQuitAsync], ["Dock", quitFromDockAsync]] as const)
    (way === "Dock" && process.platform !== "darwin" ? test.skip : test)(`says so for a quit from the ${way}, stays open on Cancel, and Quit now ends the app and its runtime`, async ({ mainProcess }) => {
      const window = mainProcess.window;
      const runtime = await mainProcess.readRuntimeProcessIdAsync() ?? 0;
      expect(MainProcessFixture.isAlive(runtime)).toBe(true);
      await freezeAsync(mainProcess);
      const notice = window.getByRole("dialog", { name: "Noldova Desktop Sample can't quit yet" });

      const started = Date.now();
      await quitFromAsync(mainProcess);
      await expect(notice).toBeVisible();
      expect(Date.now() - started, limit).toBeGreaterThanOrEqual(2_000);
      await expect(notice.locator(".nol-quit-text")).toHaveText(["It's very busy and hasn't saved everything.", "You can wait, or quit now. Work that is still running stops."]);
      await expect(notice.getByRole("button", { name: "Quit now" })).toBeFocused();
      if (way === "system")
        await mainProcess.checkpointAsync("quit-busy");
      await notice.getByRole("button", { name: "Cancel" }).click();
      await expect(notice).toHaveCount(0);
      expect(await mainProcess.isVisibleAsync()).toBe(true);
      expect(MainProcessFixture.isAlive(runtime)).toBe(true);

      const exited = waitForExitAsync(mainProcess);
      await quitFromAsync(mainProcess);
      await expect(notice).toBeVisible();
      await notice.getByRole("button", { name: "Quit now" }).click();

      expect(await exited).toBe(0);
      await expect.poll(() => MainProcessFixture.isAlive(runtime), { timeout: 10_000 }).toBe(false);
      expect(mainProcess.acceptFailures(quitNow)).toHaveLength(1);
      mainProcess.acceptFailures(endedRuntime);
    });

  test("takes the question away and quits by itself once the runtime answers, and a second quit meanwhile opens no other", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const runtime = await mainProcess.readRuntimeProcessIdAsync() ?? 0;
    await freezeAsync(mainProcess);
    await mainProcess.application.evaluate(({ dialog }) => {
      const asked: string[] = [];
      globalThis.desktopAskedBoxes = asked;
      dialog.showMessageBox = (first: unknown) => {
        asked.push(String(first));
        return Promise.resolve({ response: 0, checkboxChecked: false });
      };
    });

    await quitAsync(mainProcess);
    await expect(window.getByRole("dialog", { name: "Noldova Desktop Sample can't quit yet" })).toBeVisible();
    await quitAsync(mainProcess);
    if (process.platform === "darwin")
      await clickMenuQuitAsync(mainProcess);
    await expect(window.getByRole("dialog")).toHaveCount(1);
    expect(await mainProcess.application.evaluate(() => globalThis.desktopAskedBoxes)).toEqual([]);
    const exited = waitForExitAsync(mainProcess);
    await writeFile(thawedFile(mainProcess), String.empty);

    expect(await exited).toBe(0);
    await expect.poll(() => MainProcessFixture.isAlive(runtime), { timeout: 30_000 }).toBe(false);
    expect(mainProcess.acceptFailures(quitNow)).toHaveLength(0);
    mainProcess.acceptFailures(endedRuntime);
  });

  test("keeps a text the module couldn't save on the device, says so, and has it back at the next start", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const file = path.join(mainProcess.root, "device", mainProcess.instanceFileOf("kept-texts.json"));
    const note = await TabContentFixture.openAsync(window, "document/notes.note/1");
    await freezeAsync(mainProcess);
    await note.getByRole("textbox", { name: "Summary" }).fill("Written while nothing answers");
    const notice = window.getByRole("dialog", { name: "Noldova Desktop Sample can't quit yet" });

    await quitAsync(mainProcess);
    await expect(notice).toBeVisible();
    await expect(notice.locator(".nol-quit-text")).toHaveText(["It's very busy and hasn't saved everything.",
      "You can wait, or quit now. Work that is still running stops.", /^Your summary of “.+” is kept for next time\.$/]);
    await expect(notice.getByRole("button", { name: "Quit now" })).toBeFocused();
    await mainProcess.checkpointAsync("quit-busy-text-kept");
    const written = await stat(file);
    const exited = waitForExitAsync(mainProcess);
    await notice.getByRole("button", { name: "Quit now" }).click();
    expect(await exited).toBe(0);
    if (process.platform !== "win32")
      expect(written.mode & 0o777).toBe(0o600);
    expect(mainProcess.acceptFailures(quitNow)).toHaveLength(1);
    mainProcess.acceptFailures(endedRuntime);

    await mainProcess.startAfterExitAsync();
    const again = await TabContentFixture.openAsync(mainProcess.window, "document/notes.note/1");
    await expect(again.getByRole("textbox", { name: "Summary" })).toHaveValue("Written while nothing answers");
    await expect.poll(() => existsSync(file)).toBe(false);
    await again.getByRole("textbox", { name: "Summary" }).clear();
  });

  for (const works of [false, true])
    test(`a cancelled quit stops nothing once the runtime goes on, ${works ? "also after the person chose to stop the work" : "without work"}`, async ({ mainProcess }) => {
      const window = mainProcess.window;
      const runtime = await mainProcess.readRuntimeProcessIdAsync();
      if (works) {
        await expect(window.locator("nol-tab[data-tab-key=\"document/notes.note/2\"]")).toBeVisible();
        await ClockWorkFixture.beginAsync(mainProcess);
        await quitAsync(mainProcess);
        await expect(window.getByRole("dialog", { name: "Work is still running" })).toBeVisible();
      }
      await freezeAsync(mainProcess);
      if (works)
        await window.getByRole("button", { name: "Stop the work and quit" }).click();
      else
        await quitAsync(mainProcess);
      const notice = window.getByRole("dialog", { name: "Noldova Desktop Sample can't quit yet" });
      await notice.getByRole("button", { name: "Cancel" }).click();
      await expect(notice).toHaveCount(0);

      await writeFile(thawedFile(mainProcess), String.empty);
      await PageBridgeFixture.payloadAsync(window, "clock.time", null);

      expect(await ClockWorkFixture.readAsync(mainProcess.dataDirectory)).toEqual(works ? [ClockWorkFixture.WORK] : []);
      expect(await mainProcess.readRuntimeProcessIdAsync()).toBe(runtime);
      if (works)
        await ClockWorkFixture.finishAsync(mainProcess.dataDirectory);
      mainProcess.acceptFailures(endedRuntime);
    });

  test("keeps saying that text will be lost once the runtime goes on, until the person answers", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const note = await TabContentFixture.openAsync(window, "document/notes.note/1");
    const summary = note.getByRole("textbox", { name: "Summary" });
    await summary.fill("Private: kept only in this window");
    await freezeAsync(mainProcess);
    await quitAsync(mainProcess);
    const notice = window.getByRole("dialog", { name: "Noldova Desktop Sample can't quit yet" });
    await expect(notice.getByRole("button", { name: "Cancel" })).toBeFocused();

    await writeFile(thawedFile(mainProcess), String.empty);
    await PageBridgeFixture.payloadAsync(window, "clock.time", null);
    await PageBridgeFixture.payloadAsync(window, "clock.time", null);
    await expect(notice).toBeVisible();
    await notice.getByRole("button", { name: "Cancel" }).click();

    await expect(notice).toHaveCount(0);
    await expect(summary).toHaveValue("Private: kept only in this window");
    await summary.clear();
    mainProcess.acceptFailures(endedRuntime);
  });

  test("asks before it quits without text that can't be kept, keeps it on Cancel, and quits anyway when the person says so", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const note = await TabContentFixture.openAsync(window, "document/notes.note/1");
    const summary = note.getByRole("textbox", { name: "Summary" });
    await summary.fill("Private: kept only in this window");
    const question = window.getByRole("dialog", { name: "Quit Noldova Desktop Sample?" });

    await quitAsync(mainProcess);

    await expect(question.locator(".nol-quit-text")).toHaveText(["Text isn't saved. If you quit now, it's lost."]);
    await expect(question.getByRole("button", { name: "Cancel" })).toBeFocused();
    await mainProcess.checkpointAsync("quit-loses-text");
    await window.keyboard.press("Enter");
    await expect(question).toHaveCount(0);
    await expect(summary).toHaveValue("Private: kept only in this window");
    await PageBridgeFixture.payloadAsync(window, "clock.time", null);
    const exited = waitForExitAsync(mainProcess);
    await quitAsync(mainProcess);
    await question.getByRole("button", { name: "Quit anyway" }).click();

    expect(await exited).toBe(0);
    mainProcess.acceptFailures(quitNow);
    mainProcess.acceptFailures(endedRuntime);
    mainProcess.acceptFailures(/^main: \S+ The runtime ended its connection to the main process, so the main process connects again\.$/);
  });

  test("quits by itself when macOS shuts down, without an answer from the person", async ({ mainProcess }) => {
    test.skip(process.platform !== "darwin", "Windows and Linux end the app's processes themselves.");
    const runtime = await mainProcess.readRuntimeProcessIdAsync() ?? 0;
    await freezeAsync(mainProcess);
    const exited = waitForExitAsync(mainProcess);

    await mainProcess.application.evaluate(({ app, powerMonitor }) => {
      powerMonitor.emit("shutdown");
      app.quit();
    });
    await expect(mainProcess.window.getByRole("dialog", { name: "Noldova Desktop Sample can't quit yet" })).toBeVisible();

    expect(await exited).toBe(0);
    await expect.poll(() => MainProcessFixture.isAlive(runtime), { timeout: 10_000 }).toBe(false);
    expect(mainProcess.acceptFailures(quitNow)).toHaveLength(1);
    mainProcess.acceptFailures(endedRuntime);
  });

  test("says so for the window's close button, and closing it now needs nothing from the runtime", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const exits = process.platform !== "darwin" && !await PageBridgeFixture.evaluateAsync(window, t => t.readTrayAvailable());
    const runtime = await mainProcess.readRuntimeProcessIdAsync() ?? 0;
    await freezeAsync(mainProcess);
    const notice = window.getByRole("dialog", { name: exits ? "Noldova Desktop Sample can't quit yet" : "This window can't close yet" });
    const exited = exits ? waitForExitAsync(mainProcess) : null;
    const closed = window.waitForEvent("close", { timeout: 30_000 });

    await mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close());
    await expect(notice).toBeVisible();
    await notice.getByRole("button", { name: exits ? "Quit now" : "Close now" }).click();
    await closed;

    if (Object.isNull(exited)) {
      const quit = waitForExitAsync(mainProcess);
      await mainProcess.application.evaluate(({ dialog }) => {
        dialog.showMessageBox = async (first: unknown, second?: unknown) => {
          const options = second ?? first;
          const buttons = typeof options === "object" && options !== null && "buttons" in options && Array.isArray(options.buttons) ? options.buttons.map(String) : [];
          return { response: buttons.indexOf("Quit now"), checkboxChecked: false };
        };
      });
      await quitAsync(mainProcess);
      expect(await quit).toBe(0);
    }
    else
      expect(await exited).toBe(0);
    await expect.poll(() => MainProcessFixture.isAlive(runtime), { timeout: 10_000 }).toBe(false);
    mainProcess.acceptFailures(quitNow);
    mainProcess.acceptFailures(endedRuntime);
  });
});

test.describe("a blocked page at close", () => {
  const limit = "a timing lower bound: the close waits out the 5 s answer limit of a page that doesn't respond; a busy machine only lengthens it";
  for (const action of ["Close", "Quit"])
    for (const draft of [true, false])
      test(`${action} ${draft ? "asks before losing unsaved text" : "continues after a cleared draft"}`, async ({ mainProcess }) => {
        const page = mainProcess.window;
        const note = await TabContentFixture.openAsync(page, "document/notes.note/1");
        const summary = note.getByRole("textbox", { name: "Summary" });
        await summary.fill("Draft kept only in this window");
        if (!draft)
          await summary.clear();
        const exits = action === "Quit" || process.platform !== "darwin" && !await PageBridgeFixture.evaluateAsync(page, t => t.readTrayAvailable());
        await mainProcess.stopTracingAsync();
        await mainProcess.application.evaluate(async ({ BrowserWindow, dialog }) => {
          const win = BrowserWindow.getAllWindows()[0];
          if (win === undefined)
            throw new Error("The Notes window is missing.");
          const asked: string[] = [];
          globalThis.desktopAskedBoxes = asked;
          dialog.showMessageBox = (first: unknown, second?: unknown) => {
            const options = second ?? first;
            const message = typeof options === "object" && options !== null && "message" in options ? String(options.message) : "";
            const buttons = typeof options === "object" && options !== null && "buttons" in options && Array.isArray(options.buttons) ? options.buttons.map(String) : [];
            asked.push(`${message} ${buttons.join("/")}`);
            return Promise.resolve({ response: asked.length === 2 ? 1 : 0, checkboxChecked: false });
          };
          const debug = win.webContents.debugger;
          debug.attach();
          const blocked = new Promise<void>(resolve => win.webContents.on("console-message", event => {
            if (event.message === "blocked")
              resolve();
          }));
          void debug.sendCommand("Runtime.evaluate", { expression: "console.debug('blocked'); for (;;);" }).catch(() => undefined);
          await blocked;
          win.on("close", event => {
            if (!event.defaultPrevented && debug.isAttached())
              void debug.sendCommand("Runtime.terminateExecution").catch(() => undefined);
          });
        });
        const closeAsync = async (): Promise<void> => {
          if (action === "Quit")
            await quitAsync(mainProcess);
          else
            await mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close());
        };
        if (draft) {
          const asked = Date.now();
          await closeAsync();
          await expect.poll(() => mainProcess.application.evaluate(() => globalThis.desktopAskedBoxes), { timeout: 20_000 })
            .toEqual(["This window hasn’t finished saving. Keep open/Close anyway"]);
          expect(Date.now() - asked, limit).toBeGreaterThanOrEqual(5_000);
          expect(await mainProcess.isVisibleAsync()).toBe(true);
        }
        const exit = exits ? waitForExitAsync(mainProcess) : null;
        const closed = page.waitForEvent("close", { timeout: 30_000 });
        const started = Date.now();
        expect(mainProcess.failures.filter(t => endedScript.test(t))).toEqual([]);
        await closeAsync();
        await closed;
        if (!Object.isNull(exit))
          expect(await exit).toBe(0);
        mainProcess.acceptFailures(quitNow);
        expect(mainProcess.acceptFailures(endedScript).length).toBeLessThanOrEqual(1);
        if (!draft)
          mainProcess.acceptFailures(endedRuntime);
        const choices = mainProcess.acceptFailures(/^main: \S+ The person chose (?:Keep open|Close anyway)\.$/);
        expect(choices.map(t => t.replace(/^main: \S+ The person chose /, ""))).toEqual(draft ? ["Keep open.", "Close anyway."] : []);
        expect(Date.now() - started, limit).toBeGreaterThanOrEqual(5_000);
      });
});

test.describe("saving before quitting", () => {
  const readMainProcessLogAsync = async (mainProcess: MainProcessFixture): Promise<string> =>
    await readFile(path.join(mainProcess.dataDirectory, "logs", "main.log"), "utf8");

  test("names the module whose window part's save fails, stays open on Cancel, and quits once it saves @smoke", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const note = await TabContentFixture.openAsync(window, "document/notes.note/1");
    await note.locator("[data-fixture-content=notes-save-fails]").click();
    const notice = window.getByRole("dialog", { name: "Notes couldn't save" });

    await quitAsync(mainProcess);

    await expect(notice).toBeVisible();
    await expect(notice.locator(".nol-quit-text")).toHaveText(["The disk is full.", "If you quit now, what couldn't be saved is lost."]);
    await expect(notice.getByRole("button", { name: "Cancel" })).toBeFocused();
    await expect.poll(() => readMainProcessLogAsync(mainProcess)).toMatch(/Window error in notes: WindowPartSaveFailedException: Its window part failed to save while Noldova Desktop Sample was closing\.\n/);
    await mainProcess.checkpointAsync("quit-save-failed");
    await window.keyboard.press("Enter");
    await expect(notice).toHaveCount(0);
    expect(await mainProcess.isVisibleAsync()).toBe(true);
    await note.locator("[data-fixture-content=notes-save-saves]").click();
    const exited = waitForExitAsync(mainProcess);
    await quitAsync(mainProcess);

    expect(await exited).toBe(0);
    expect(mainProcess.acceptFailures(/Window error in notes: |^renderer: ERROR WindowPartSaveFailedException: Its window part failed to save while Noldova Desktop Sample was closing\./).length).toBeGreaterThan(0);
  });

  test("quits after 4 seconds without a window part whose save never settles, and logs a warning naming the module", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const note = await TabContentFixture.openAsync(window, "document/notes.note/1");
    await note.locator("[data-fixture-content=notes-save-hangs]").click();
    const exited = waitForExitAsync(mainProcess);
    const started = Date.now();

    await quitAsync(mainProcess);

    expect(await exited).toBe(0);
    expect(Date.now() - started, "a timing lower bound: the quit waits out the 4 s save limit before it closes; a busy machine only lengthens it").toBeGreaterThanOrEqual(4000);
    expect(await readMainProcessLogAsync(mainProcess)).toContain(
      "Window error in notes: Its window part did not finish saving within 4 seconds while Noldova Desktop Sample was closing; Noldova Desktop Sample closed without it.");
    expect(mainProcess.acceptFailures(/Window error in notes: Its window part did not finish saving within 4 seconds/).length).toBeGreaterThan(0);
  });
});
