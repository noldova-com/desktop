/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { spawn } from "node:child_process";
import { chmod, mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import "@noldova/context.core";
import { expect, test } from "@playwright/test";

const answered: string = `
const { app, dialog } = require("electron");
dialog.showMessageBox = async (...values) => {
  const options = values.at(-1);
  process.stdout.write(\`BOX \${JSON.stringify({ message: options.message, detail: options.detail, profile: app.getPath("userData") })}\n\`);
  return { response: 0, checkboxChecked: false };
};
`;

test("a start whose profile takes no lock shows why in a message box, leaves the profile alone and quits", async () => {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), "refused-start-")));
  try {
    const box = path.join(root, "box.cjs");
    const temporary = path.join(root, "temporary");
    const profile = path.join(root, "profile");
    await writeFile(box, answered);
    await mkdir(temporary);
    await mkdir(profile);
    if (process.platform === "win32")
      await mkdir(path.join(profile, "lockfile"));
    else
      await chmod(profile, 0o500);
    const kept = await readdir(profile);
    const child = spawn(await readFile(path.resolve("_build", "development-app", "path.txt"), "utf8"), ["-r", box, path.resolve("_build", "development-package"),
      `--data-dir=${path.join(root, "data")}`, `--device-dir=${path.join(root, "device")}`, `--user-data-dir=${profile}`, "--disable-gpu", "--disable-software-rasterizer",
      ...process.platform === "darwin" ? ["--use-mock-keychain"] : process.platform === "linux" ? ["--no-sandbox"] : []], {
      env: { ...process.env, TMPDIR: temporary, TEMP: temporary, TMP: temporary },
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 40_000,
      killSignal: "SIGKILL"
    });
    let output = String.empty;
    for (const stream of [child.stdout, child.stderr])
      stream.setEncoding("utf8").on("data", (t: string) => output += t);
    const code = await new Promise<number | null>(resolve => child.once("close", resolve));

    const shown = output.split("\n").find(t => t.startsWith("BOX "))?.slice(4);
    expect(shown, output).toBeDefined();
    const reason = process.platform === "win32" ? `lock ${profile}, though no other Noldova Desktop Sample has it open.` : `has no permission to write in ${profile}.`;
    const told: unknown = JSON.parse(String(shown));
    expect(told).toEqual({ message: "Noldova Desktop Sample could not start", detail: expect.stringContaining(reason), profile: expect.stringContaining(temporary) });
    expect(code, output).toBe(1);
    expect(await readdir(profile)).toEqual(kept);
    expect((await readdir(temporary, { recursive: true })).filter(t => path.dirname(t).startsWith("noldova-desktop-"))).toEqual([]);
  }
  finally {
    await rm(root, { recursive: true, force: true, maxRetries: 10 });
  }
});
