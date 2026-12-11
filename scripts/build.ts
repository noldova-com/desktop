/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import path from "node:path";

import { BuildDeadline } from "./build-deadline.ts";
import { BuildStep } from "./build-step.ts";
import { NpmCi } from "./npm-ci.ts";
import { Resources } from "./resources.ts";

const root = path.join(import.meta.dirname, Resources.parentFolder);
const commandLine = path.join(root, ...Resources.buildCommandLineSegments);
const npm = process.env[Resources.npmPathVariable];
const options = process.argv.slice(2);
const part = process.env[Resources.buildPartVariable] ?? "";
const parts = part === "" ? [] : [part];
const deadline = BuildDeadline.fromEnvironment(process.env);
const step = new BuildStep(deadline, t => process.stderr.write(t));
const bootstrapped = existsSync(path.join(root, Resources.nodeModulesFolder)) || npm === undefined ? Resources.successExitCode
  : NpmCi.run(npm, Resources.buildBootstrapArguments, root, t => process.stderr.write(t), undefined, undefined, deadline);
const installed = bootstrapped !== Resources.successExitCode || options.includes(Resources.buildListCopiesOption) ? bootstrapped
  : await step.runAsync([commandLine, Resources.buildInstallCommand, ...parts], root);
process.exitCode = installed !== Resources.successExitCode ? installed : await step.runAsync([commandLine, Resources.buildCommand, ...options, ...parts], root);
if (bootstrapped !== Resources.successExitCode && deadline.isPast() && deadline.minutes !== null)
  process.stderr.write(Resources.formatBuildOutOfTime(deadline.minutes));
