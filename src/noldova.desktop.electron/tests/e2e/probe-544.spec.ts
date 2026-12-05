import { execFile } from "node:child_process";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import { installedElectron } from "./fixtures/installed-electron.fixture.ts";
import type { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";

const OUT = path.join(os.tmpdir(), "probe-544.txt");
const note = (line: string): void => appendFileSync(OUT, `${new Date().toISOString()} ${line}\n`);

async function appIdAsync(mainProcess: MainProcessFixture): Promise<string> {
  const launch = await mainProcess.application.evaluate(({ app }) => ({ isPackaged: app.isPackaged && process.defaultApp !== true, executablePath: process.execPath, argv: process.argv, workingDirectory: process.cwd() }));
  const script = path.resolve("node_modules", "@noldova", "desktop.electron", "main.js");
  return (await installedElectron.TaskbarIdentity.createAsync(launch.isPackaged, launch.executablePath, launch.executablePath, script, launch.argv, launch.workingDirectory)).appId;
}

async function historyAsync(appId: string, command: string): Promise<string> {
  const { stdout } = await promisify(execFile)("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
    "$null = [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]; " + command.replaceAll("APPID", appId)], { encoding: "utf8", windowsHide: true, timeout: 30_000 });
  return stdout.trim();
}

const list = (appId: string): Promise<string> => historyAsync(appId, "$h = @([Windows.UI.Notifications.ToastNotificationManager]::History.GetHistory('APPID')); \"count=$($h.Count) \" + (($h | ForEach-Object { \"[tag=$($_.Tag) group=$($_.Group) expires=$($_.ExpirationTime)]\" }) -join ' ')");

async function hookAsync(mainProcess: MainProcessFixture): Promise<void> {
  await mainProcess.application.evaluate(({ Notification }) => {
    globalThis.desktopWindowCalls = [];
    const calls = globalThis.desktopWindowCalls;
    const show = Notification.prototype.show;
    Notification.prototype.show = function (this: Electron.Notification): void {
      for (const name of ["show", "close", "click", "failed"] as const)
        this.on(name as "show", () => calls.push(`${new Date().toISOString()} hint ${name}`));
      const close = this.close;
      this.close = function (this: Electron.Notification): void {
        calls.push(`${new Date().toISOString()} hint.close() called`);
        close.call(this);
      };
      show.call(this);
    };
  });
}

async function runAsync(mainProcess: MainProcessFixture, label: string, untilFiled: boolean, clear: boolean): Promise<void> {
  const appId = await appIdAsync(mainProcess);
  if (clear)
    await historyAsync(appId, "[Windows.UI.Notifications.ToastNotificationManager]::History.Clear('APPID')");
  note(`${label} appId=${appId} before: ${await list(appId)}`);
  await hookAsync(mainProcess);
  const child = mainProcess.application.process();
  const exited = new Promise<number | null>(resolve => child.once("exit", resolve));
  await mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close());
  await expect.poll(() => mainProcess.application.evaluate(() => globalThis.desktopWindowCalls?.some(t => t.endsWith("hint show")) === true)).toBe(true);
  note(`${label} shown: ${await list(appId)}`);
  if (untilFiled) {
    await expect.poll(() => mainProcess.application.evaluate(() => globalThis.desktopWindowCalls?.some(t => t.endsWith("hint close")) === true), { timeout: 60_000 }).toBe(true);
    note(`${label} after the hint's close event: ${await list(appId)}`);
  }
  note(`${label} events before quit: ${JSON.stringify(await mainProcess.application.evaluate(() => globalThis.desktopWindowCalls))}`);
  await mainProcess.application.evaluate(({ app }) => app.quit());
  note(`${label} exit ${await exited}`);
  for (const wait of [500, 2_000, 5_000]) {
    await new Promise(resolve => setTimeout(resolve, wait));
    note(`${label} ${wait} ms after quit: ${await list(appId)}`);
  }
}

test.describe.configure({ mode: "serial" });

test.describe("probe 544", () => {
  test.skip(process.platform !== "win32", "Windows only");

  test("a: quit while the hint is on screen", async ({ mainProcess }) => {
    writeFileSync(OUT, "");
    await runAsync(mainProcess, "A", false, true);
  });

  test("b: quit after the hint was filed", async ({ mainProcess }) => {
    await runAsync(mainProcess, "B", true, true);
  });

  test("c: quit at once with an older hint in the history", async ({ mainProcess }) => {
    await runAsync(mainProcess, "C", false, false);
  });

  test("report", () => {
    expect(readFileSync(OUT, "utf8")).toBe("PROBE");
  });
});
