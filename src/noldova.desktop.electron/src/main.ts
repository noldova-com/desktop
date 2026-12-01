/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { CommandLineStart } from "./services/command-line-start.js";

await CommandLineStart.startAsync(process.argv, async commandArguments => {
  const [{ CommandLineRelay }, { Resources }] = await Promise.all([import("./services/command-line-relay.js"), import("./resources.js")]);
  return new CommandLineRelay((program, args, options) => spawnSync(program, [...args], options), process.execPath,
    join(dirname(fileURLToPath(import.meta.url)), ...Resources.repositoryRootSegments, ...Resources.desktopToolsEntrySegments), process.env, process.stderr)
    .relay(commandArguments);
}, async () => {
  await import("./app-main.js");
}, code => process.exit(code), process.stderr);
