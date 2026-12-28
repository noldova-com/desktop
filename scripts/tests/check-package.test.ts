/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { after, describe, it } from "node:test";

import { StepCommandsFixture } from "./fixtures/step-commands.fixture.ts";
import type { WorkflowStepRun } from "./fixtures/workflow-step-run.fixture.ts";
import { WorkflowShellsFixture } from "./fixtures/workflow-shells.fixture.ts";
import { WorkflowStepFixture } from "./fixtures/workflow-step.fixture.ts";

const WORKFLOWS: string = path.resolve(import.meta.dirname, "..", "..", ".github", "workflows");
const CHECK: string = WorkflowStepFixture.readRun("check-package.yml", "Check the package");
const TARGETS: string = WorkflowStepFixture.readRun("release-app.yml", "List the targets, apart from those the release signs");
const PASSED: string = "(needs.check-package.result == 'success' || inputs.package-check == '')";
const DISPLAY: Readonly<Record<string, string>> = {
  "xvfb-run": "while [[ \"$1\" == --* ]]; do shift; done; \"$@\"",
  "xprop": "if [ -f \"$RUNNER_TEMP/managed\" ]; then echo '_NET_SUPPORTING_WM_CHECK(WINDOW): window id # 0x200001'; else echo '_NET_SUPPORTING_WM_CHECK:  not found.'; fi"
};
const WITH_MANAGER: Readonly<Record<string, string>> = { ...DISPLAY, "openbox": ": > \"$RUNNER_TEMP/managed\"" };
const WITHOUT_MANAGER: Readonly<Record<string, string>> = { ...DISPLAY, "openbox": "return 1", "sleep": "return 0" };
const PROGRAMS: readonly string[] = ["mkdir", "grep", "bash"];
const shells = await WorkflowShellsFixture.startAsync(4);

after(async () => {
  await shells[Symbol.asyncDispose]();
});

function readText(workflow: string): string {
  return readFileSync(path.join(WORKFLOWS, workflow), "utf8").replaceAll("\r\n", "\n");
}

function readJob(workflow: string, job: string): string {
  const text = readText(workflow);
  const start = text.indexOf(`\n  ${job}:\n`);
  assert.ok(start >= 0, `${workflow} has no ${job} job.`);
  const end = /\n {2}\S/.exec(text.slice(start + 1));
  return text.slice(start, end === null ? text.length : start + 1 + end.index);
}

async function checkAsync(system: string, command: string, commands: Readonly<Record<string, string>>): Promise<WorkflowStepRun> {
  await using fakes = await StepCommandsFixture.createAsync(commands, "sleep" in commands ? PROGRAMS : [...PROGRAMS, "sleep"]);
  const temp = StepCommandsFixture.toShell(fakes.folder);
  return await shells.take().runAsync(CHECK, fakes.folder, fakes.bin, { RUNNER_OS: system, RUNNER_TEMP: temp, BASH_ENV: fakes.functions, COMMAND: command });
}

async function listAsync(rows: readonly string[]): Promise<string> {
  await using fakes = await StepCommandsFixture.createAsync({});
  const services = path.join(fakes.folder, "desktop.build", "package", "services");
  await mkdir(services, { recursive: true });
  await writeFile(path.join(services, "release-command-line.js"), `console.log(${JSON.stringify(rows.join("\n"))});`);
  const output = path.join(fakes.folder, "output.txt");
  await writeFile(output, "");
  const run = await shells.take().runAsync(TARGETS, fakes.folder, fakes.bin,
    { RUNNER_TEMP: StepCommandsFixture.toShell(fakes.folder), GITHUB_OUTPUT: StepCommandsFixture.toShell(output), SIGNING: "windows macos" });
  assert.equal(run.status, 0, run.errors);
  return (await readFile(output, "utf8")).split("\n").find(t => t.startsWith("check-targets="))?.slice("check-targets=".length) ?? "";
}

describe("the check of an app's packages", () => {
  it("runs only for an app that names one, after every package is built and signed", () => {
    const job = readJob("release-app.yml", "check-package");

    assert.ok(job.includes("needs: [check, build, build-signed]"), job);
    assert.ok(job.includes("inputs.package-check != ''"), job);
    assert.ok(job.includes("uses: $/.github/workflows/check-package.yml"), job);
  });

  it("holds the release and the internal feed until it passed, and holds neither for an app without one", () => {
    for (const name of ["publish", "internal"]) {
      const job = readJob("release-app.yml", name);

      assert.ok(job.includes("needs: [versions, check, build, build-signed, check-package]"), name);
      assert.ok(job.includes(PASSED), name);
    }
  });

  it("gets no secret and only reads", () => {
    const [caller, check] = [readJob("release-app.yml", "check-package"), readText("check-package.yml")];

    for (const text of [caller, check]) {
      assert.doesNotMatch(text, /secrets|environment:|: write/);
      assert.ok(text.includes("    permissions:\n      actions: read\n      contents: read\n"), text);
    }
    assert.ok(check.includes("persist-credentials: false"));
  });

  it("runs on GitHub's machines for each x64 and macOS target, the signed ones too, whatever runner packaged it", async () => {
    const own = JSON.stringify("[\"self-hosted\",\"Windows\"]");
    const listed = await listAsync(["linux-x64", "linux-arm64", "windows-x64", "windows-arm64", "macos-x64", "macos-arm64"].map(t => {
      const [platform, architecture] = t.split("-");
      return `${t}|${own}|${architecture}|${platform}|each night`;
    }));

    const targets: readonly Readonly<Record<string, string>>[] = JSON.parse(listed);
    assert.deepEqual(targets.map(t => [`${t["platform"]}-${t["architecture"]}`, JSON.parse(t["runner"] ?? "")]), [
      ["linux-x64", "ubuntu-24.04"],
      ["windows-x64", "windows-2025"],
      ["macos-x64", "macos-15-intel"],
      ["macos-arm64", "macos-15"]
    ]);
  });

  it("runs the command with the folders of the packages and the evidence, and ends as it ends", async () => {
    const command = "[ -d \"$PACKAGE_EVIDENCE\" ] && echo \"${PACKAGE_FOLDER##*/} ${PACKAGE_EVIDENCE##*/}\"; exit 3";
    const windows = await checkAsync("Windows", command, {});
    const linux = await checkAsync("Linux", command, WITH_MANAGER);

    assert.deepEqual([windows.status, windows.output], [3, "files evidence\n"], windows.errors);
    assert.deepEqual([linux.status, linux.output], [3, "files evidence\n"], linux.errors);
  });

  it("fails on Linux without running the command when the display gets no window manager", async () => {
    const run = await checkAsync("Linux", "echo ran", WITHOUT_MANAGER);

    assert.deepEqual([run.status, run.output], [1, "::error::The virtual display had no window manager after 10 seconds.\n"]);
  });

  it("ends within ten minutes on each target, and keeps the evidence of a check that failed or ran out of time", () => {
    const check = readText("check-package.yml");

    assert.match(check, /- name: Keep the check's evidence\n {8}if: failure\(\) \|\| cancelled\(\)\n/);
    assert.match(check, /- name: Check the package\n {8}timeout-minutes: 6\n/);
    assert.match(check, /\n {4}runs-on: .+\n {4}timeout-minutes: 10\n/);
  });
});
