/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { spawn } from "node:child_process";
import { once } from "node:events";
import { writeFile } from "node:fs/promises";

import { expect, test } from "@playwright/test";

import { ProcessIdInvalidException } from "./exceptions/process-id-invalid.exception.ts";
import { ProcessControl } from "./fixtures/process-control.ts";

test.describe("ending a program that a test started", () => {
  test("signals nothing for a number that isn't one program's id, or for a file that is missing, is empty or holds anything but an id", async ({}, testInfo) => {
    const file = testInfo.outputPath("child.pid");
    const signalled: number[] = [];
    const kill = process.kill;
    process.kill = processId => {
      signalled.push(processId);
      return true;
    };
    try {
      for (const processId of [0, 1, -1, -4_321, 1.5, Number.NaN, Number.POSITIVE_INFINITY])
        expect(() => { ProcessControl.stop(processId); }).toThrow(new ProcessIdInvalidException(processId));
      ProcessControl.stopWritten(file);
      await writeFile(file, "\n");
      ProcessControl.stopWritten(file);
      await writeFile(file, "0\n");
      expect(() => { ProcessControl.stopWritten(file); }).toThrow(ProcessIdInvalidException);
    }
    finally {
      process.kill = kill;
    }

    expect(signalled).toEqual([]);
  });

  test("ends the program whose id a file holds", async ({}, testInfo) => {
    const file = testInfo.outputPath("child.pid");
    const child = spawn(process.execPath, ["-e", "setInterval(() => undefined, 1000)"], { stdio: "ignore" });
    try {
      await once(child, "spawn");
      const exited = once(child, "exit");
      await writeFile(file, `${child.pid}\n`);

      ProcessControl.stopWritten(file);

      const [code] = await exited;
      expect(code).not.toBe(0);
    }
    finally {
      child.kill("SIGKILL");
    }
  });
});
