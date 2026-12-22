/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import { runInNewContext } from "node:vm";

import { FolderCreation } from "../../src/noldova.desktop.build/src/services/files/folder-creation.ts";
import { WorkflowStepFixture } from "./fixtures/workflow-step.fixture.ts";

const WORKFLOW: readonly string[] = readFileSync(path.resolve(import.meta.dirname, "..", "..", ".github", "workflows", "release-app.yml"), "utf8").split(/\r?\n/);
const LIST: string = WorkflowStepFixture.readRun("release-app.yml", "List the macOS installer packages to install before publishing");
const REQUIRE: string = WorkflowStepFixture.readRun("release-app.yml", "Require a GitHub-hosted runner of the package's processor");
const TARGETS: string = "linux-x64,windows-x64,macos-x64,macos-arm64";
const COMMANDS: string = "release-publish, release-install, release-lock";
const NONE: string = "installer-targets=[]\ninstalled-targets=\n";

function readJob(job: string): readonly string[] {
  const start = WORKFLOW.indexOf(`  ${job}:`);
  assert.ok(start >= 0, `release-app.yml has no ${job} job.`);
  const end = WORKFLOW.findIndex((t, index) => index > start && /^ {2}\S/.test(t));
  return WORKFLOW.slice(start + 1, end < 0 ? WORKFLOW.length : end);
}

function starts(job: string, install: string, internalFeed: string, runCancelled: boolean = false): boolean {
  const condition = /^ {4}if: \$\{\{ (.+) \}\}$/m.exec(readJob(job).join("\n"))?.[1] ?? assert.fail(`release-app.yml's ${job} job has no condition.`);
  const values: Readonly<Record<string, string>> = { "needs.check.result": "success", "needs.build.result": "success", "needs.build-signed.result": "success",
    "needs.install.result": install, "inputs.internal-feed": internalFeed, "inputs.update-feed": "" };
  const script = condition.replace(/(?:needs|inputs)\.[\w.-]+/g, t => JSON.stringify(values[t] ?? assert.fail(`The test has no value for ${t}.`)))
    .replace("cancelled()", String(runCancelled));
  return runInNewContext(script) === true;
}

async function listAsync(installFolder: string | undefined, targets: string, updateFeed: string = "", commands: string = COMMANDS): Promise<string> {
  const folder = await FolderCreation.createTemporaryAsync("release-install-");
  try {
    const services = path.join(folder, "desktop.build", "package", "services");
    const outputs = path.join(folder, "outputs.txt");
    await mkdir(services, { recursive: true });
    await writeFile(path.join(services, "release-command-line.js"), `process.stderr.write(${JSON.stringify(commands)}); process.exitCode = 2;`);
    await writeFile(path.join(folder, "package.json"), JSON.stringify({ desktop: { product: { installFolder } } }));
    await writeFile(outputs, "");
    const result = await WorkflowStepFixture.runAsync(LIST, folder, folder, { MANIFEST: "package.json", RELEASE_TARGETS: targets, UPDATE_FEED: updateFeed,
      RUNS_ON_MACOS_ARM64: "\"macos-15\"", RUNS_ON_MACOS_X64: "\"macos-15-intel\"", GITHUB_OUTPUT: outputs });
    return result.status === 0 ? await readFile(outputs, "utf8") : `${result.status} ${result.output}`;
  }
  finally {
    await rm(folder, { recursive: true, force: true });
  }
}

async function requireAsync(runner: string): Promise<string> {
  const folder = await FolderCreation.createTemporaryAsync("release-install-runner-");
  try {
    const result = await WorkflowStepFixture.runAsync(REQUIRE, folder, folder, { TARGET: "macos-x64", RUNNER: runner });
    return `${result.status} ${result.output}`;
  }
  finally {
    await rm(folder, { recursive: true, force: true });
  }
}

describe("release-app.yml's install of the macOS packages", () => {
  it("lists each macOS target of an app that ships a .pkg with its GitHub-hosted runner", async () => {
    assert.equal(await listAsync("Sample Makers", TARGETS), "installer-targets=[{\"target\":\"macos-x64\",\"runner\":\"macos-15-intel\"},{\"target\":\"macos-arm64\",\"runner\":\"macos-15\"}]\n"
      + "installed-targets=macos-x64,macos-arm64\n");
  });

  it("lists nothing for an app without a .pkg, a release without macOS or a test of updating", async () => {
    assert.deepEqual([await listAsync(undefined, TARGETS, "", ""), await listAsync("Sample Makers", "linux-x64,windows-x64", "", ""),
      await listAsync("Sample Makers", TARGETS, "http://127.0.0.1:47325/", "")], [NONE, NONE, NONE]);
  });

  it("fails, before any build, when the app's desktop.build has no release-install", async () => {
    assert.equal(await listAsync("Sample Makers", TARGETS, "", "release-publish, release-lock"), "1 ::error::The desktop.build the app's lockfile locks has no release-install command, which this "
      + "release-app.yml's install job runs; lock the desktop.build of the Noldova Desktop version this release-app.yml comes from.\n");
    assert.ok(readJob("check").some(t => t.includes("name: List the macOS installer packages")));
  });

  it("installs only on a GitHub-hosted runner of the package's processor", async () => {
    const refused = (runner: string): string => `1 ::error::The macos-x64 package is installed on a GitHub-hosted macos-x64 runner, not on ${runner}; name one with installer-runs-on-macos-x64.\n`;

    assert.deepEqual([await requireAsync("github-hosted macos-x64"), await requireAsync("github-hosted macos-arm64"), await requireAsync("self-hosted macos-x64")],
      ["0 ", refused("github-hosted macos-arm64"), refused("self-hosted macos-x64")]);
  });

  it("holds back publish and internal unless the install passed or had nothing to install", () => {
    for (const job of ["publish", "internal"]) {
      const lines = readJob(job);
      const condition = lines.find(t => t.startsWith("    if: ")) ?? "";

      assert.ok(lines.includes("    needs: [versions, check, build, build-signed, install]"), job);
      assert.ok(condition.includes("&& (needs.install.result == 'success' || needs.install.result == 'skipped') &&"), condition);
    }
  });

  it("starts publish and internal after an install that passed or had nothing to install, and after no other", () => {
    for (const [job, feed] of Object.entries({ publish: "", internal: "build" })) {
      const started = ["success", "skipped", "failure", "cancelled"].filter(t => starts(job, t, feed));

      assert.deepEqual(started, ["success", "skipped"], job);
      assert.equal(starts(job, "success", feed, true), false, job);
    }
  });

  it("reads the repository alone and takes no secret", () => {
    const install = readJob("install");
    const permissions = install.indexOf("    permissions:");

    assert.deepEqual(install.slice(permissions + 1, permissions + 3), ["      contents: read", "    steps:"]);
    assert.deepEqual(install.filter(t => t.includes("secrets.") || t.includes("environment: ")), []);
  });
});
