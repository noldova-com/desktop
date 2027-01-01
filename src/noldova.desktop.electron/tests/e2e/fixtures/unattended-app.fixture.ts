/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { expect } from "@playwright/test";

import { CleanupSteps } from "./cleanup-steps.ts";

export class UnattendedApp {
  private static readonly QUIT_LIMIT: number = 20_000;
  private static readonly OUTPUT_LIMIT: number = 2_000;

  private readonly root: string;
  private readonly address: string;
  private readonly other: string;

  public constructor(root: string, address: string, other: string) {
    this.root = root;
    this.address = address;
    this.other = other;
  }

  public async runAsync(script: string, checkAsync: () => Promise<void>): Promise<void> {
    const file = path.join(this.root, "driver.cjs");
    const quit = path.join(this.root, "quit.txt");
    await writeFile(file, UnattendedApp.formatDriver(script));
    const child = spawn(await readFile(path.resolve("_build", "development-app", "path.txt"), "utf8"), ["-r", file, path.resolve("_build", "development-package"),
      `--data-dir=${path.join(this.root, "data")}`, `--device-dir=${path.join(this.root, "device")}`, "--disable-gpu", "--disable-software-rasterizer",
      "--disable-features=TcpPortRandomizationWin",
      ...process.platform === "darwin" ? ["--use-mock-keychain"] : process.platform === "linux" ? ["--no-sandbox", "--open-sites-without-sandbox", "--password-store=basic"] : []], {
      env: { ...process.env, DRIVER_ADDRESS: this.address, DRIVER_OTHER: this.other, DRIVER_QUIT: quit },
      stdio: ["ignore", "pipe", "pipe"]
    });
    let output = String.empty;
    for (const stream of [child.stdout, child.stderr])
      stream.setEncoding("utf8").on("data", (t: string) => output += t);
    const closed = once(child, "close");
    const exited = once(child, "exit");
    for (const end of [closed, exited])
      void end.catch(() => undefined);
    const failures = await CleanupSteps.collectFailuresAsync([
      async () => {
        await expect.poll(() => output, { message: "the app opens the page", timeout: 60_000 }).toMatch(/^(?:STARTED|FAILED) /m);
        expect(output, "the driver's steps").not.toMatch(/^FAILED /m);
        await checkAsync();
      },
      () => UnattendedApp.quitAsync(child, exited, quit),
      async () => {
        await Promise.race([closed, once(AbortSignal.timeout(UnattendedApp.OUTPUT_LIMIT), "abort")]);
        for (const stream of [child.stdout, child.stderr])
          stream.destroy();
      }
    ]);
    if (failures.length > 0)
      throw new AggregateError(failures, [...failures.map(t => t instanceof Error ? t.message : String(t)), "The app's output:", output].join("\n"));
  }

  private static async quitAsync(child: ChildProcess, exited: Promise<unknown[]>, quit: string): Promise<void> {
    const endAsync = (): Promise<unknown[] | null> => Promise.race([exited, once(AbortSignal.timeout(UnattendedApp.QUIT_LIMIT), "abort").then(() => null)]);
    try {
      await writeFile(quit, String.empty);
    }
    catch (error) {
      child.kill("SIGKILL");
      await endAsync();
      throw error;
    }
    const end = await endAsync();
    if (Object.isNull(end)) {
      child.kill("SIGKILL");
      throw new Error(`The app still ran ${UnattendedApp.QUIT_LIMIT} ms after it was asked to quit, so it was killed.`);
    }
    const [code, signal] = end;
    if (code !== 0)
      throw new Error(`The app ended with ${String(code ?? signal)}.`);
  }

  private static formatDriver(script: string): string {
    return `
const { app, BrowserWindow, webContents } = require("electron");
const { existsSync } = require("node:fs");
const { setTimeout: pause } = require("node:timers/promises");
const { DRIVER_ADDRESS: address, DRIVER_OTHER: other, DRIVER_QUIT: quit } = process.env;
const untilAsync = async (step, read) => {
  for (;;) {
    const value = await Promise.resolve().then(read).catch(() => undefined);
    if (value)
      return value;
    if (step !== untilAsync.step)
      process.stdout.write(\`STEP \${untilAsync.step = step}\n\`);
    await pause(100);
  }
};
app.whenReady().then(async () => {
  const window = await untilAsync("window", () => BrowserWindow.getAllWindows().find(t => t.webContents.getURL().startsWith("desktop-window:")));
  const page = window.webContents;
  const run = script => page.executeJavaScript(script);
  await untilAsync("notes", () => run('document.querySelector("[data-fixture-content=notes-list]") !== null'));
  await untilAsync("paint", () => run('performance.getEntriesByName("first-contentful-paint").length > 0'));
  const runCommandAsync = async (title, command) => {
    for (const type of ["keyDown", "keyUp"])
      page.sendInputEvent({ type, keyCode: "P", modifiers: [process.platform === "darwin" ? "meta" : "control", "shift"] });
    await untilAsync("search", () => run('document.activeElement?.getAttribute("role") === "combobox" && document.activeElement.value === ">"'));
    await run('document.activeElement.setSelectionRange(9, 9)');
    await page.insertText(title);
    await untilAsync("command", () => run(\`document.querySelector("[role=option]")?.getAttribute("data-item") === "desktop.commands/\${command}"\`));
    for (const type of ["keyDown", "keyUp"])
      page.sendInputEvent({ type, keyCode: "Enter" });
  };
  await runCommandAsync("Open the page", "pages.openPage");
  await untilAsync("view", () => run('Boolean(document.querySelector("[data-fixture-content=pages-view-0]")?.getAttribute("data-view"))'));
  const askAsync = (method, payload) => run(\`desktop.request(\${JSON.stringify(method)}, \${JSON.stringify(payload)})\`);
  await askAsync("pages.allow", [address, other]);
  const started = await askAsync("pages.navigate", { view: 0, url: address + "/page" });
  if (started.kind !== "Response" || started.payload?.kind !== "Started")
    throw new Error("The page didn't start: " + JSON.stringify(started));
  const view = await untilAsync("loaded", () => webContents.getAllWebContents().find(t => t.getURL() === address + "/page" && !t.isLoading()));
  ${script}
  process.stdout.write(\`STARTED \${JSON.stringify(started)}\n\`);
}).catch(error => process.stdout.write(\`FAILED \${error.stack}\n\`));
const quitting = setInterval(() => {
  if (existsSync(quit)) {
    clearInterval(quitting);
    process.stdout.write("QUITS\\n");
    app.quit();
  }
}, 100);
`;
  }
}
