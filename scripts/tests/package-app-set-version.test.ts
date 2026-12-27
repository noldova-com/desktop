/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { after, describe, it } from "node:test";

import { StepCommandsFixture } from "./fixtures/step-commands.fixture.ts";
import { WorkflowShellsFixture } from "./fixtures/workflow-shells.fixture.ts";
import { WorkflowStepFixture } from "./fixtures/workflow-step.fixture.ts";

const NPM = [
  "{ printf '[\"%s\"' \"$1\"; shift; printf ',\"%s\"' \"$@\"; printf ']\\n'; } >> arguments.txt",
  "if [ \"$FAKE_STATUS\" = 0 ]; then printf '{\"name\":\"app\",\"version\":\"%s\"}' \"$FAKE_WRITES\" > app/package.json; fi",
  "return \"$FAKE_STATUS\""
].join("\n");

const shells = await WorkflowShellsFixture.startAsync(3);

after(async () => {
  await shells[Symbol.asyncDispose]();
});

async function runAsync(version: string, writes: string, status: number = 0):
  Promise<{ status: number | null, output: string, calls: string, programs: readonly string[], manifest: string }> {
  await using fakes = await StepCommandsFixture.createAsync({ "npm": NPM }, ["node"]);
  const manifest = path.join(fakes.folder, "app", "package.json");
  await mkdir(path.dirname(manifest));
  await writeFile(manifest, JSON.stringify({ name: "app", version: "1.2.3" }));
  const result = await shells.take().runAsync(WorkflowStepFixture.readRun("package-app.yml", "Set the version"), fakes.folder, fakes.bin,
    { VERSION: version, APP_FOLDER: "app", FAKE_WRITES: writes, FAKE_STATUS: String(status), BASH_ENV: fakes.functions });
  return { status: result.status, output: result.output, calls: await readFile(path.join(fakes.folder, "arguments.txt"), "utf8"),
    programs: await fakes.readProgramsAsync(), manifest: await readFile(manifest, "utf8") };
}

describe("package-app.yml's set-version step", () => {
  it("runs the repository's set-version script with the release's version and passes once the app's manifest holds it", async () => {
    const result = await runAsync("1.2.4", "1.2.4");

    assert.equal(result.status, 0, result.output);
    assert.equal(result.calls, `${JSON.stringify(["run", "set-version", "--", "1.2.4"])}\n`);
    assert.equal(JSON.parse(result.manifest).version, "1.2.4");
    assert.deepEqual(result.programs, ["node"]);
  });

  it("fails naming the version the script left in the app's manifest", async () => {
    const result = await runAsync("1.2.4", "1.2.3");

    assert.equal(result.status, 1);
    assert.equal(result.output, "::error::npm run set-version left app/package.json at 1.2.3, not 1.2.4.\n");
  });

  it("fails with the script's own status when it fails, before reading the manifest", async () => {
    const result = await runAsync("1.2.4", "1.2.4", 3);

    assert.equal(result.status, 3);
    assert.equal(result.output, "");
    assert.equal(JSON.parse(result.manifest).version, "1.2.3");
    assert.deepEqual(result.programs, []);
  });
});
