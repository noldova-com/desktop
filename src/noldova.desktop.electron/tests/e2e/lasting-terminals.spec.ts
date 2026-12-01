/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */


import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";

import { CliFixture } from "./fixtures/cli.fixture.ts";
import { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";

test.describe("lasting pseudo-terminals", () => {
  const runAsync = async (dataDirectory: string, command: string, ...commandArguments: string[]): Promise<JsonReader> =>
    JsonReader.parse(await CliFixture.runAsync("run", command, ...commandArguments, "--json", "--data-dir", dataDirectory));

  const waitForReplacementAsync = async (mainProcess: MainProcessFixture, runtime: number): Promise<void> => {
    await expect.poll(async () => {
      const replacement = await mainProcess.readRuntimeProcessIdAsync();
      return !Object.isUndefined(replacement) && replacement !== runtime && MainProcessFixture.isAlive(replacement);
    }, { timeout: 30_000 }).toBe(true);
  };

  test("a lasting pseudo-terminal outlives a runtime that stops and one that is killed, and gives its kept output before live output @smoke", async ({ mainProcess }) => {
    const dataDirectory = mainProcess.dataDirectory;
    const started = (await runAsync(dataDirectory, "clock.startProgram", JSON.stringify("lasting"))).readInteger("processId");
    mainProcess.acceptRuntimeEnds();

    await MainProcessFixture.stopRuntimeAsync(dataDirectory);
    const isAliveAfterStop = MainProcessFixture.isAlive(started);
    const first = await runAsync(dataDirectory, "clock.attachProgram");
    const runtime = await mainProcess.readRuntimeProcessIdAsync() ?? 0;
    process.kill(runtime, "SIGKILL");
    await expect.poll(() => MainProcessFixture.isAlive(runtime)).toBe(false);
    const isAliveAfterKill = MainProcessFixture.isAlive(started);
    await waitForReplacementAsync(mainProcess, runtime);
    const second = await runAsync(dataDirectory, "clock.attachProgram");
    await CliFixture.runAsync("run", "clock.stopProgram", "--data-dir", dataDirectory);

    expect(isAliveAfterStop).toBe(true);
    expect(isAliveAfterKill).toBe(true);
    expect(first.readString("keys")).toBe("clock-shell");
    expect(first.readInteger("processId")).toBe(started);
    expect(first.readString("replay")).toContain("got:before");
    expect(first.readString("live")).toContain("got:after");
    expect(second.readString("keys")).toBe("clock-shell");
    expect(second.readInteger("processId")).toBe(started);
    expect(second.readString("replay")).toMatch(/got:before[\s\S]*got:after/u);
    expect(second.readString("live")).toContain("got:after");
    await expect.poll(() => MainProcessFixture.isAlive(started), { timeout: 10_000 }).toBe(false);
  });
});
