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
import { WorkflowConditionFixture } from "./fixtures/workflow-condition.fixture.ts";
import { WorkflowShellsFixture } from "./fixtures/workflow-shells.fixture.ts";
import { WorkflowStepFixture } from "./fixtures/workflow-step.fixture.ts";

const WORKFLOWS: string = path.resolve(import.meta.dirname, "..", "..", ".github", "workflows");
const CHECK: string = WorkflowStepFixture.readRun("check-package.yml", "Check the package");
const TARGETS: string = WorkflowStepFixture.readRun("release-app.yml", "List the targets, apart from those the release signs");
const TIME: string = WorkflowStepFixture.readRun("check-package.yml", "Leave two of the job's ten minutes to keep the evidence");
const BUILT: Readonly<Record<string, string>> = { check: "success", build: "success", "build-signed": "success" };
const RELEASE: Readonly<Record<string, string>> = { "package-check": "node check.ts", "update-feed": "", "internal-feed": "" };
const WITHOUT_CHECK: Readonly<Record<string, string>> = { ...RELEASE, "package-check": "" };
const ENDS: readonly string[] = ["success", "failure", "cancelled", "skipped"];
const DISPLAY: Readonly<Record<string, string>> = {
  "xvfb-run": "while [[ \"$1\" == --* ]]; do shift; done; \"$@\"",
  "xprop": "if [ -f \"$RUNNER_TEMP/managed\" ]; then echo '_NET_SUPPORTING_WM_CHECK(WINDOW): window id # 0x200001'; else echo '_NET_SUPPORTING_WM_CHECK:  not found.'; fi"
};
const WITH_MANAGER: Readonly<Record<string, string>> = { ...DISPLAY, "openbox": ": > \"$RUNNER_TEMP/managed\"" };
const WITHOUT_MANAGER: Readonly<Record<string, string>> = { ...DISPLAY, "openbox": "return 1", "sleep": "SECONDS=10" };
const PROGRAMS: readonly string[] = ["mkdir", "grep", "bash"];
const CHILD: string = "bash -c '[ -d \"$2\" ] && echo \"${1##*/temp } ${2##*/temp }\"; exit \"$3\"' check \"$PACKAGE_FOLDER\" \"$PACKAGE_EVIDENCE\"";
const shells = await WorkflowShellsFixture.startAsync(10);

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
  const temp = `${StepCommandsFixture.toShell(fakes.folder)}/temp folder`;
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
  it("runs only for an app that names one, once every package is built and signed, and never for a test of updating", () => {
    const condition = new WorkflowConditionFixture(readJob("release-app.yml", "check-package"));

    assert.ok(condition.isMet(BUILT, RELEASE));
    assert.ok(condition.isMet({ ...BUILT, build: "skipped" }, RELEASE));
    assert.ok(condition.isMet(BUILT, { ...RELEASE, "internal-feed": "build" }));
    assert.ok(!condition.isMet(BUILT, WITHOUT_CHECK));
    assert.ok(!condition.isMet(BUILT, { ...RELEASE, "update-feed": "http://127.0.0.1:8080/" }));
    assert.ok(!condition.isMet(BUILT, RELEASE, true));
    for (const job of Object.keys(BUILT))
      assert.ok(!condition.isMet({ ...BUILT, [job]: "failure" }, RELEASE), job);
  });

  it("holds the release and the internal feed until it passed, and holds neither for an app without one", () => {
    for (const [name, feed] of [["publish", ""], ["internal", "build"]] as const) {
      const job = readJob("release-app.yml", name);
      const condition = new WorkflowConditionFixture(job);
      const [checked, unchecked] = [{ ...RELEASE, "internal-feed": feed }, { ...WITHOUT_CHECK, "internal-feed": feed }];

      assert.ok(job.includes("\n    needs: [versions, check, build, build-signed, check-package]\n"), name);
      assert.deepEqual(ENDS.filter(t => condition.isMet({ ...BUILT, "check-package": t }, checked)), ["success"], name);
      assert.ok(condition.isMet({ ...BUILT, "check-package": "skipped" }, unchecked), name);
      assert.ok(!condition.isMet({ ...BUILT, "check-package": "success" }, checked, true), name);
      for (const needed of Object.keys(BUILT))
        for (const inputs of [checked, unchecked])
          assert.ok(!condition.isMet({ ...BUILT, "check-package": "success", [needed]: "failure" }, inputs), `${name} after ${needed}`);
    }
    const publish = new WorkflowConditionFixture(readJob("release-app.yml", "publish"));
    assert.ok(!publish.isMet({ ...BUILT, "check-package": "skipped" }, { ...RELEASE, "update-feed": "http://127.0.0.1:8080/" }));
  });

  it("gets the app's command, folder and revision, the packages' version and the targets to check", () => {
    const job = readJob("release-app.yml", "check-package");

    assert.ok(job.includes("\n    needs: [check, build, build-signed]\n"), job);
    assert.ok(job.includes("\n    uses: $/.github/workflows/check-package.yml\n"), job);
    assert.deepEqual(job.slice(job.indexOf("\n    with:\n")).trim().split("\n").slice(1).map(t => t.trim()), [
      "command: ${{ inputs.package-check }}",
      "app-folder: ${{ inputs.app-folder }}",
      "repository: ${{ inputs.source-repository }}",
      "revision: ${{ inputs.revision }}",
      "version: ${{ needs.check.outputs.package-version || inputs.version }}",
      "targets: ${{ needs.check.outputs.check-targets }}"
    ]);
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

  it("runs the command with the folders of the packages and the evidence, and ends as the program it runs ends", async () => {
    for (const [system, commands] of [["Windows", {}], ["Linux", WITH_MANAGER]] as const)
      for (const status of [0, 3]) {
        const run = await checkAsync(system, `${CHILD} ${status}`, commands);

        assert.deepEqual([run.status, run.output], [status, "folder/package-check/files folder/package-check/evidence\n"], `${system}: ${run.errors}`);
      }
  });

  it("fails on Linux without running the command when the display gets no window manager", async () => {
    const run = await checkAsync("Linux", "echo ran", WITHOUT_MANAGER);

    assert.deepEqual([run.status, run.output], [1, "::error::The virtual display had no window manager after 10 seconds.\n"]);
  });

  it("gives the check the time that setting up left, with two of the job's ten minutes kept for the evidence", async () => {
    const times: (readonly [number | null, string])[] = [];
    for (const seconds of [0, 180, 290, 330]) {
      await using fakes = await StepCommandsFixture.createAsync({ "date": "echo 100000" });
      const output = path.join(fakes.folder, "output.txt");
      await writeFile(output, "");
      const run = await shells.take().runAsync(TIME, fakes.folder, fakes.bin,
        { GITHUB_OUTPUT: StepCommandsFixture.toShell(output), CHECK_BEGAN: String(100_000 - seconds), BASH_ENV: fakes.functions });
      times.push([run.status, (await readFile(output, "utf8")).trim()]);
    }
    const check = readText("check-package.yml");

    assert.deepEqual(times, [[0, "minutes=6"], [0, "minutes=5"], [0, "minutes=3"], [1, ""]]);
    assert.match(check, /\n {4}runs-on: .+\n {4}timeout-minutes: 10\n/);
    assert.match(check, /\n {4}steps:\n {6}- name: Note when the job began\n/);
    assert.match(check, /- name: Check the package\n {8}timeout-minutes: \$\{\{ fromJSON\(steps\.time\.outputs\.minutes\) \}\}\n/);
  });

  it("keeps the evidence of a check that failed or ran out of time, within the two minutes left for it", () => {
    assert.match(readText("check-package.yml"), /- name: Keep the check's evidence\n {8}if: failure\(\) \|\| cancelled\(\)\n {8}timeout-minutes: 2\n/);
  });
});
