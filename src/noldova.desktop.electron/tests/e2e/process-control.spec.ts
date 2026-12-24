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
  test("refuses every number that isn't one program's id", () => {
    for (const processId of [0, 1, -1, -4_321, 1.5, Number.NaN, Number.POSITIVE_INFINITY])
      expect(() => { ProcessControl.stop(processId); }).toThrow(new ProcessIdInvalidException(processId));
  });

  test("ends none for a file that is missing or empty, refuses one with anything but an id, and ends the program whose id it holds", async ({}, testInfo) => {
    const file = testInfo.outputPath("child.pid");
    const child = spawn(process.execPath, ["-e", "setInterval(() => undefined, 1000)"], { stdio: "ignore" });
    try {
      await once(child, "spawn");
      const exited = once(child, "exit");

      ProcessControl.stopWritten(file);
      await writeFile(file, "\n");
      ProcessControl.stopWritten(file);
      await writeFile(file, "0\n");
      expect(() => { ProcessControl.stopWritten(file); }).toThrow(ProcessIdInvalidException);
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
