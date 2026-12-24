/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";

import "@noldova/context.core";
import { expect, test } from "@playwright/test";

import { MachineState } from "./fixtures/machine-state.ts";

test.describe("the machine's state after a failed test", () => {
  test.skip(process.platform === "win32", "The harness reads it on Linux and macOS only.");

  test("lists the load, the memory, the swap and the ten busiest programs", async ({}, testInfo) => {
    await MachineState.attachAsync(testInfo);

    const lines = String(testInfo.attachments.find(t => t.name === MachineState.FILE)?.body ?? String.empty).split("\n");

    expect(lines[0]).toMatch(/^load averages: \d+\.\d\d, \d+\.\d\d, \d+\.\d\d on \d+ processors$/u);
    expect(lines[1]).toMatch(/^memory: \d+ MB free of \d+ MB$/u);
    expect(lines[2]).toMatch(process.platform === "darwin"
      ? /^swap: vm\.swapusage: total = .+ used = .+ free = .+; kern\.memorystatus_vm_pressure_level: \d$/u
      : /^swap: SwapCached: .+; SwapTotal: .+; SwapFree: .+$/u);
    expect(lines[3]).toBe(`busiest programs (${MachineState.HEADER}):`);
    expect(lines.slice(4).map(t => /^\d+ \d+ [\d.]+ [\d:.-]+ [\d:-]+ \d+ [^/]/u.test(t))).toEqual(Array.from({ length: 10 }, () => true));
  });

  test("puts the busiest program first and names each without its folder", () => {
    const listing = ["    1     0   0.4   0:07.61 01-02:03:04  12288 launchd", "  310     1 187.5  12:41.02       21:07 921600 mds_stores",
      "  311   310  42.0   0:02.10       00:09   1024 /opt/tools/Electron Helper ", ""].join("\n");

    expect(MachineState.busiestOf(listing, "darwin").split("\n"))
      .toEqual(["310 1 187.5 12:41.02 21:07 900 mds_stores", "311 310 42.0 0:02.10 00:09 1 Electron Helper", "1 0 0.4 0:07.61 01-02:03:04 12 launchd"]);
  });

  test("names a Linux program by its first word, as npm puts its arguments into its name there, and keeps the slash of a kernel thread's name", () => {
    const listing = ["  70 1 5.0 00:00:02 00:21 2048 npm run test:e2", "  71 70 1.5 00:00:01 00:20 1024 node-MainThread",
      "  72 1 0.3 00:00:00 00:20 1024 /opt/tools/run --key", "  15 2 0.2 00:00:09 01:00 0 ksoftirqd/0", "   2 0 0.1 00:00:00 01:00 0 kthreadd"].join("\n");

    expect(MachineState.busiestOf(listing, "linux").split("\n"))
      .toEqual(["70 1 5.0 00:00:02 00:21 2 npm", "71 70 1.5 00:00:01 00:20 1 node-MainThread", "72 1 0.3 00:00:00 00:20 1 run",
        "15 2 0.2 00:00:09 01:00 0 ksoftirqd/0", "2 0 0.1 00:00:00 01:00 0 kthreadd"]);
  });

  test("says why it couldn't list the programs, and keeps the rest", async () => {
    const lines = (await MachineState.readAsync("trb-no-such-ps")).split("\n");

    expect([lines[1]?.startsWith("memory: "), lines.at(-1)]).toEqual([true, "not read: spawn trb-no-such-ps ENOENT"]);
  });

  test("stops a listing that hangs at its limit, even one whose child holds its output open", async ({}, testInfo) => {
    const hanging = testInfo.outputPath("hanging-ps");
    const file = testInfo.outputPath("child.pid");
    await writeFile(hanging, `#!/bin/sh\nsleep 600 &\necho $! > "${file}"\nexec sleep 600\n`, { mode: 0o755 });

    const lines = (await MachineState.readAsync(hanging, 1_000)).split("\n");
    const child = existsSync(file) ? Number(await readFile(file, "utf8")) : 0;
    if (child > 0)
      process.kill(child);

    expect(lines.at(-1)).toBe("not read: Waited 1000 ms for the output of hanging-ps, but it did not happen.");
  });
});
