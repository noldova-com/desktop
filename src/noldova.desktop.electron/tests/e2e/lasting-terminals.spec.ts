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
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";

test.describe("lasting pseudo-terminals", () => {
  const runAsync = async (dataDirectory: string, command: string, ...commandArguments: string[]): Promise<JsonReader> =>
    JsonReader.parse(await CliFixture.runAsync("run", command, ...commandArguments, "--json", "--data-dir", dataDirectory));

  const waitForReconnectionsAsync = async (mainProcess: MainProcessFixture, count: number): Promise<void> => {
    const expected = Array.from({ length: count }, () => ["Connecting", "Ready"]).flat();
    await expect.poll(() => mainProcess.window.evaluate(() => globalThis.startups ?? []), { timeout: 30_000 }).toEqual(expected);
  };

  test("a lasting pseudo-terminal outlives a runtime that stops and one that is killed, and gives its kept output before live output @smoke", async ({ mainProcess }) => {
    const dataDirectory = mainProcess.dataDirectory;
    await PageBridgeFixture.evaluateAsync(mainProcess.window, t => {
      const states: string[] = [];
      t.onStartup(u => states.push(u.kind));
      globalThis.startups = states;
    });
    const started = (await runAsync(dataDirectory, "clock.startProgram", JSON.stringify("lasting"))).readInteger("processId");
    mainProcess.acceptRuntimeEnds();

    await MainProcessFixture.stopRuntimeAsync(dataDirectory);
    const isAliveAfterStop = MainProcessFixture.isAlive(started);
    const first = await runAsync(dataDirectory, "clock.attachProgram");
    await waitForReconnectionsAsync(mainProcess, 1);
    const runtime = await mainProcess.readRuntimeProcessIdAsync() ?? 0;
    process.kill(runtime, "SIGKILL");
    await expect.poll(() => MainProcessFixture.isAlive(runtime)).toBe(false);
    const isAliveAfterKill = MainProcessFixture.isAlive(started);
    await waitForReconnectionsAsync(mainProcess, 2);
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
