/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { writeSync } from "node:fs";
import { inspect } from "node:util";

import { ProgramGate } from "./program-gate.ts";

try {
  await ProgramGate.startAsync(process, import.meta.dirname);
}
catch (error) {
  try {
    writeSync(2, `${inspect(error).slice(0, 8000)}\n`);
  }
  finally {
    process.exit(1);
  }
}
