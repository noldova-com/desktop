/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { spawn } from "node:child_process";
import { once } from "node:events";
import { chmod, mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import "@noldova/context.core";
import { expect, test } from "@playwright/test";

const answered: string = `
const { app, dialog } = require("electron");
const { appendFileSync } = require("node:fs");
const note = step => appendFileSync(process.env.REFUSED_START_STEPS, \`\${Math.round(performance.now())} ms \${step}\n\`);
note("loaded");
app.whenReady().then(() => note("ready"));
process.on("exit", code => note(\`process exit \${code}\`));
for (const name of ["exit", "quit", "setPath"]) {
  const call = app[name].bind(app);
  app[name] = (...values) => {
    note(name);
    call(...values);
  };
}
dialog.showMessageBox = async (...values) => {
  const options = values.at(-1);
  note("box");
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
    const elevated = `${profile}-elevated`;
    const profiles = process.platform === "win32" ? [profile, elevated] : [profile];
    const steps = path.join(root, "steps.txt");
    await writeFile(box, answered);
    await mkdir(temporary);
    for (const folder of profiles) {
      await mkdir(folder);
      if (process.platform === "win32")
        await mkdir(path.join(folder, "lockfile"));
      else
        await chmod(folder, 0o500);
    }
    const kept = await Promise.all(profiles.map(t => readdir(t)));
    const child = spawn(await readFile(path.resolve("_build", "development-app", "path.txt"), "utf8"), ["-r", box, path.resolve("_build", "development-package"),
      `--data-dir=${path.join(root, "data")}`, `--device-dir=${path.join(root, "device")}`, `--user-data-dir=${profile}`, "--disable-gpu", "--disable-software-rasterizer",
      ...process.platform === "darwin" ? ["--use-mock-keychain"] : process.platform === "linux" ? ["--no-sandbox"] : []], {
      env: { ...process.env, TMPDIR: temporary, TEMP: temporary, TMP: temporary, REFUSED_START_STEPS: steps },
      stdio: ["ignore", "pipe", "pipe"]
    });
    let output = String.empty;
    for (const stream of [child.stdout, child.stderr])
      stream.setEncoding("utf8").on("data", (t: string) => output += t);
    const closed: unknown[] = await once(child, "close", { signal: AbortSignal.timeout(30_000) }).catch(async (error: unknown) => {
      const state = `exit code ${child.exitCode}, signal ${child.signalCode}`;
      child.kill("SIGKILL");
      const taken = await readFile(steps, "utf8").catch(String);
      throw new Error(`The start didn't end and close its output within 30 seconds (${state}).\nIts steps:\n${taken}\nIts output:\n${output}`, { cause: error });
    });
    const code = closed[0];

    const shown = output.split("\n").find(t => t.startsWith("BOX "))?.slice(4);
    expect(shown, output).toBeDefined();
    const refused = shown?.includes(`${path.basename(elevated)},`) ? elevated : profile;
    const reason = process.platform === "win32" ? `lock ${refused}, though no other Noldova Desktop Sample has it open.` : `has no permission to write in ${profile}.`;
    const told: unknown = JSON.parse(String(shown));
    expect(told).toEqual({ message: "Noldova Desktop Sample could not start", detail: expect.stringContaining(reason), profile: expect.stringContaining(temporary) });
    expect(code, output).toBe(1);
    expect(await Promise.all(profiles.map(t => readdir(t)))).toEqual(kept);
  }
  finally {
    await Promise.allSettled([rm(root, { recursive: true, force: true, maxRetries: 10 })]);
  }
});
