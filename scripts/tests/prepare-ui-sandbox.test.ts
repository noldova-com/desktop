/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { StepCommandsFixture } from "./fixtures/step-commands.fixture.ts";
import { WorkflowStepFixture } from "./fixtures/workflow-step.fixture.ts";

const SCRIPT = readFileSync(new URL("../prepare-ui-sandbox.sh", import.meta.url), "utf8");
const BUILD = "node src/noldova.desktop.build/src/services/desktop/development-binary.ts";
const PROBE = "unshare -Ur true";
const OWNER = "sudo --non-interactive chown root:root _build/development-app/chrome-sandbox";
const MODE = "sudo --non-interactive chmod 4755 _build/development-app/chrome-sandbox";

describe("Chromium sandbox preparation for app tests", () => {
  for (const scenario of [
    { name: "stops if the binary cannot be prepared", node: 1, namespaces: 0, sudo: "return 0", calls: [BUILD], status: 1 },
    { name: "uses user namespaces without sudo", node: 0, namespaces: 0, sudo: "return 1", calls: [BUILD, PROBE], status: 0 },
    { name: "uses the helper when namespaces are refused", node: 0, namespaces: 1, sudo: "return 0", calls: [BUILD, PROBE, OWNER, MODE], status: 0 },
    { name: "stops when ownership cannot change", node: 0, namespaces: 1, sudo: "return 1", calls: [BUILD, PROBE, OWNER], status: 1 },
    { name: "stops when the mode cannot change", node: 0, namespaces: 1, sudo: '[[ "$2" == chown ]]', calls: [BUILD, PROBE, OWNER, MODE], status: 1 }
  ]) {
    it(scenario.name, async () => {
      await using fakes = await StepCommandsFixture.createAsync({
        node: `return ${scenario.node}`,
        unshare: `return ${scenario.namespaces}`,
        sudo: scenario.sudo
      });
      const result = await WorkflowStepFixture.runAsync(SCRIPT, fakes.folder, fakes.bin, { BASH_ENV: fakes.functions });
      assert.equal(result.status, scenario.status, result.errors);
      assert.deepEqual(await fakes.readCallsAsync(), scenario.calls);
    });
  }
});
