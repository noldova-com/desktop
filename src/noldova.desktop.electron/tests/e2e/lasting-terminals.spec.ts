/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */


import "@noldova/context.core";

import { CliFixture } from "./fixtures/cli.fixture.ts";
import { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { ProcessControl } from "./fixtures/process-control.ts";
import { StartupsFixture } from "./fixtures/startups.fixture.ts";

test.describe("lasting pseudo-terminals", () => {
  test("a lasting pseudo-terminal outlives a runtime that stops and one that is killed, and gives its kept output before live output @smoke", async ({ mainProcess }) => {
    const dataDirectory = mainProcess.dataDirectory;
    await StartupsFixture.watchAsync(mainProcess.window);
    const started = (await CliFixture.runJsonAsync(dataDirectory, "clock.startProgram", JSON.stringify("lasting"))).readInteger("processId");
    mainProcess.acceptRuntimeEnds();

    await MainProcessFixture.stopRuntimeAsync(dataDirectory);
    const isAliveAfterStop = MainProcessFixture.isAlive(started);
    const first = await CliFixture.runJsonAsync(dataDirectory, "clock.attachProgram");
    await StartupsFixture.waitForReconnectionsAsync(mainProcess.window, 1);
    const runtime = await mainProcess.readRuntimeProcessIdAsync() ?? 0;
    ProcessControl.stop(runtime);
    await expect.poll(() => MainProcessFixture.isAlive(runtime)).toBe(false);
    const isAliveAfterKill = MainProcessFixture.isAlive(started);
    await StartupsFixture.waitForReconnectionsAsync(mainProcess.window, 2);
    const second = await CliFixture.runJsonAsync(dataDirectory, "clock.attachProgram");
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
    await mainProcess.checkpointAsync("lasting-terminals-after-restarts");
  });
});
