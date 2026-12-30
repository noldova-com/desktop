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

import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { StartRecordFixture } from "./fixtures/start-record.fixture.ts";

const slowStart = / The window(?: was shown before it was painted, .* because its page (?:is still loading|loaded but did not report its first paint)\.|'s page (?:loaded but its app did not start|did not report its first paint within|painted)\b)/;
const paintedLate = / The window's page painted /;
let record: StartRecordFixture | null = null;
let log: string = String.empty;

test.beforeAll(() => {
  record = StartRecordFixture.start();
});

test.afterEach(() => {
  const testInfo = test.info();
  if (!Object.isNull(record) && (slowStart.test(log) || testInfo.status !== testInfo.expectedStatus))
    process.stdout.write(`${record.describe(log, slowStart)}\n`);
});

test.afterAll(() => record?.stop());

test("the machine's first start of the app ends with a painted window, however long the machine takes for it", async ({ mainProcess }) => {
  await mainProcess.window.waitForFunction(() => performance.getEntriesByName("first-paint").length > 0, undefined, { timeout: 120_000 });

  const accepted: string[] = [];
  await expect.poll(async () => {
    log = await readFile(path.join(mainProcess.dataDirectory, "logs", "main.log"), "utf8");
    accepted.push(...mainProcess.acceptFailures(slowStart));
    return slowStart.test(log) ? accepted.some(t => paintedLate.test(t)) : accepted.length === 0;
  }, { message: "a start the app calls slow ends with a painted page", timeout: 60_000 }).toBe(true);
});
