/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";

import { BuildVariantFixture } from "./fixtures/build-variant.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";

const FRAMES: number = 120;

test.use({ mainProcessVariant: BuildVariantFixture.noModules });

test("when nobody reads the app's output any more, it goes on at rest, and an uncaught error after that stands in its log once", async ({ mainProcess }) => {
  const failure = "A failure the test threw after the output's reader ended.";
  await expect(mainProcess.window.locator("nol-empty-window")).toBeVisible();
  await mainProcess.application.evaluate(({ dialog }) => {
    const calls: string[] = [];
    globalThis.desktopFailureCalls = calls;
    dialog.showMessageBox = () => {
      calls.push("box");
      return new Promise(() => undefined);
    };
  });
  const app = mainProcess.application.process();
  app.stdout?.destroy();
  app.stderr?.destroy();

  const outcomes = await mainProcess.application.evaluate(async () => {
    const turnAsync = (): Promise<void> => new Promise(resolve => {
      setImmediate(resolve);
    });
    const writeAsync = (output: NodeJS.WriteStream): Promise<boolean> => new Promise(resolve => {
      output.write("A line nobody reads.\n", error => resolve(error === undefined || error === null));
    });
    const later: boolean[] = [];
    for (const output of [process.stdout, process.stderr]) {
      while (await writeAsync(output))
        await turnAsync();
      await turnAsync();
      later.push(await writeAsync(output));
    }
    return later;
  });
  expect(outcomes, "a write after the failed one, to stdout and to stderr").toEqual([true, true]);
  expect(await mainProcess.application.evaluate(() => globalThis.desktopFailureCalls)).toEqual([]);

  await mainProcess.application.evaluate((_, message) => {
    setImmediate(() => {
      throw new Error(message);
    });
  }, failure);
  await expect.poll(() => mainProcess.application.evaluate(() => globalThis.desktopFailureCalls)).toEqual(["box"]);
  const readUsageAsync = (): Promise<number> => mainProcess.application.evaluate(() => {
    const used = process.cpuUsage();
    return (used.user + used.system) / 1_000;
  });
  const start = await readUsageAsync();
  const elapsed = await mainProcess.window.evaluate(frames => new Promise<number>(resolve => {
    const since = performance.now();
    const count = (left: number): void => {
      if (left === 0)
        resolve(performance.now() - since);
      else
        requestAnimationFrame(() => count(left - 1));
    };
    count(frames);
  }), FRAMES);
  const load = (await readUsageAsync() - start) / elapsed;

  expect(load, "the main process's share of one processor").toBeLessThan(0.5);
  const log = await readFile(path.join(mainProcess.dataDirectory, "logs", "main.log"), "utf8");
  expect(log.split(failure)).toHaveLength(2);
  expect(log).not.toContain("EPIPE");
  await expect(mainProcess.window.locator("nol-empty-window")).toBeVisible();
});
