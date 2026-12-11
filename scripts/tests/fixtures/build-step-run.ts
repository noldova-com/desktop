/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { appendFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { BuildDeadline } from "../../build-deadline.ts";
import { BuildStep } from "../../build-step.ts";

const child = String(process.argv[2]);
const pids = String(process.argv[3]);
const folder = String(process.argv[4]);
const step = new BuildStep(new BuildDeadline(1), t => appendFileSync(path.join(folder, "report.txt"), t));
const status = await step.runAsync([child, pids], folder);
const next = await step.runAsync([child, path.join(folder, "next.txt")], folder);
writeFileSync(path.join(folder, "status.txt"), `${status} ${next}`);
process.exitCode = status;
