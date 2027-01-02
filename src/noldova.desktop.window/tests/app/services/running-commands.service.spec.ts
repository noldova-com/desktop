/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { TestBed } from "@angular/core/testing";

import { RunningCommandsService } from "../../../src/app/services/running-commands.service";

describe("RunningCommandsService", () => {
  it("waits for every running command of a module, also one that fails, and for none of another module", async () => {
    const running = TestBed.inject(RunningCommandsService);
    const ends: (() => void)[] = [];
    const begin = (moduleId: string): Promise<void> => running.track(moduleId, new Promise<void>((resolve, reject) => {
      ends.push(ends.length === 0 ? resolve : () => reject(new Error("The disk is full.")));
    }));
    const order: string[] = [];
    const first = begin("notes").then(() => order.push("first"));
    const second = begin("notes").catch(() => order.push("second"));
    void begin("clock");

    const settled = running.settleAsync("notes").then(() => order.push("settled"));
    const before = ["notes", "clock", "alarm"].map(t => running.has(t));
    ends[0]?.();
    await first;
    ends[1]?.();
    await Promise.all([second, settled]);

    expect([before, order, ["notes", "clock"].map(t => running.has(t))]).toEqual([[true, true, false], ["first", "second", "settled"], [false, true]]);
  });
});
