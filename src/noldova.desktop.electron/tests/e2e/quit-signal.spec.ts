/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFile } from "node:fs/promises";

import "@noldova/context.core";

import { expect, test } from "./fixtures/main-process-test.fixture.ts";

async function readGroupAsync(processId: number): Promise<number> {
  const stat = await readFile(`/proc/${processId}/stat`, "utf8");
  return Number(stat.slice(stat.lastIndexOf(")") + 2).split(" ")[2]);
}

test.describe("quitting on the signals a session's end sends to the app's processes", () => {
  test.skip(process.platform !== "linux", "Only Linux ends a session by sending SIGTERM or SIGHUP to every process of the app.");

  for (const signal of ["SIGTERM", "SIGHUP"] as const)
    test(`${signal} to the app's whole process group quits it with exit code 0, as the person's own Quit does`, async ({ mainProcess }) => {
      await expect(mainProcess.window.locator("nol-window")).toBeVisible();
      const child = mainProcess.application.process();
      const processId = child.pid ?? 0;
      expect(await readGroupAsync(processId)).toBe(processId);
      const exited = new Promise<number | null>(resolve => child.once("exit", resolve));

      process.kill(-processId, signal);

      expect(await exited).toBe(0);
    });
});
