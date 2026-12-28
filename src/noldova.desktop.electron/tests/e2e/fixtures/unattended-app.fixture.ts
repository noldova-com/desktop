/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { expect } from "@playwright/test";

// The development app as a person starts it, with no test tool attached: Playwright holds each new page of the app until it attached to it, which hides what the app does too late.
export class UnattendedApp {
  private readonly root: string;
  private readonly address: string;
  private readonly other: string;

  public constructor(root: string, address: string, other: string) {
    this.root = root;
    this.address = address;
    this.other = other;
  }

  // Opens the address's /page in the first view of the Pages module, runs the script there with that page as view, and then checks while the app runs.
  public async runAsync(script: string, checkAsync: () => Promise<void>): Promise<void> {
    const file = path.join(this.root, "driver.cjs");
    await writeFile(file, UnattendedApp.formatDriver(script));
    const child = spawn(await readFile(path.resolve("_build", "development-app", "path.txt"), "utf8"), ["-r", file, path.resolve("_build", "development-package"),
      `--data-dir=${path.join(this.root, "data")}`, `--device-dir=${path.join(this.root, "device")}`, "--disable-gpu", "--disable-software-rasterizer",
      ...process.platform === "darwin" ? ["--use-mock-keychain"] : process.platform === "linux" ? ["--no-sandbox", "--open-sites-without-sandbox", "--password-store=basic"] : []], {
      env: { ...process.env, DRIVER_ADDRESS: this.address, DRIVER_OTHER: this.other },
      stdio: ["pipe", "pipe", "pipe"]
    });
    let output = String.empty;
    for (const stream of [child.stdout, child.stderr])
      stream.setEncoding("utf8").on("data", (t: string) => output += t);
    const closed = once(child, "close");
    try {
      await expect.poll(() => output, { message: "the app opens the page", timeout: 60_000 }).toMatch(/^(?:STARTED|FAILED) /m);
      await checkAsync();
    }
    catch (error) {
      throw new Error(`The app's output:\n${output}`, { cause: error });
    }
    finally {
      child.stdin.end("end");
      await Promise.race([closed, once(AbortSignal.timeout(20_000), "abort")]);
      child.kill("SIGKILL");
      await closed;
    }
  }

  private static formatDriver(script: string): string {
    return `
const { app, BrowserWindow, webContents } = require("electron");
const { setTimeout: pause } = require("node:timers/promises");
const { DRIVER_ADDRESS: address, DRIVER_OTHER: other } = process.env;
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
  const command = process.platform === "darwin" ? "meta" : "control";
  await untilAsync("search", async () => {
    if (await run('document.activeElement?.getAttribute("role") === "combobox"'))
      return true;
    for (const type of ["keyDown", "keyUp"])
      page.sendInputEvent({ type, keyCode: "P", modifiers: [command, "shift"] });
    await pause(1000);
    return false;
  });
  await run('document.activeElement.setSelectionRange(9, 9)');
  await page.insertText("Open the page");
  await untilAsync("command", () => run('document.querySelector("[role=option]")?.getAttribute("data-item") === "desktop.commands/pages.openPage"'));
  for (const type of ["keyDown", "keyUp"])
    page.sendInputEvent({ type, keyCode: "Enter" });
  await untilAsync("view", () => run('Boolean(document.querySelector("[data-fixture-content=pages-view-0]")?.getAttribute("data-view"))'));
  const started = await untilAsync("page", async () => {
    await run(\`desktop.request("pages.allow", \${JSON.stringify([address, other])})\`);
    const answer = await run(\`desktop.request("pages.navigate", \${JSON.stringify({ view: 0, url: address + "/page" })})\`);
    return answer.kind === "Response" && answer.payload?.kind === "Started" && answer;
  });
  const view = await untilAsync("loaded", () => webContents.getAllWebContents().find(t => t.getURL() === address + "/page" && !t.isLoading()));
  ${script}
  process.stdout.write(\`STARTED \${JSON.stringify(started)}\n\`);
}).catch(error => process.stdout.write(\`FAILED \${error.stack}\n\`));
process.stdin.once("data", () => app.quit());
`;
  }
}
