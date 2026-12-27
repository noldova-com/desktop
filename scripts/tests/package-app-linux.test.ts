/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import { StepCommandsFixture } from "./fixtures/step-commands.fixture.ts";
import { WorkflowShellsFixture } from "./fixtures/workflow-shells.fixture.ts";
import { WorkflowStepFixture } from "./fixtures/workflow-step.fixture.ts";

const WORKFLOW = "package-app.yml";
const SMOKE = WorkflowStepFixture.readRun(WORKFLOW, "Install, start and quit the package");
const LIBFUSE = WorkflowStepFixture.readRun(WORKFLOW, "Remove libfuse2, which a stock Ubuntu does not install");
const SCREEN = "xvfb-run --auto-servernum --error-file=$RUNNER_TEMP/xvfb.log --server-args=-screen 0 1920x1080x24 npm run package:smoke";
const SKIPPED = "::notice::Skipped the Debian package's install smoke, which needs root: this self-hosted runner has none, and CI's run on a GitHub-hosted runner covers it.";
const SANDBOX_PROFILE = "::notice::Requiring Chromium's sandbox: the self-hosted runners' AppArmor profile noldova-runner-chromium gives the AppImage's mount a user namespace.";
const SMOKE_FAKES = {
  "xvfb-run": "case \"$*\" in *--no-sandbox*) : > \"$RUNNER_TEMP/appimage_extracted_1\" ;; esac",
  "sysctl": "echo 0"
};
const LIBFUSE_PROGRAMS = ["grep"];
const shells = await WorkflowShellsFixture.startAsync(9);

after(async () => {
  await shells[Symbol.asyncDispose]();
});

function libfuseFakes(installed: boolean): Readonly<Record<string, string>> {
  return {
    "dpkg-query": installed ? "case \"$*\" in *libfuse2t64*) return 1 ;; *) echo 'install ok installed' ;; esac" : "return 1",
    "sudo": "return 0",
    "ldconfig": "return 0"
  };
}

async function runAsync(text: string, commands: Readonly<Record<string, string>>, hosted: boolean, programs: readonly string[] = []):
  Promise<{ status: number | null, calls: readonly string[], programs: readonly string[], output: string }> {
  await using fakes = await StepCommandsFixture.createAsync(commands, programs);
  const temp = StepCommandsFixture.toShell(fakes.folder);
  const result = await shells.take().runAsync(text, fakes.folder, fakes.bin,
    { RUNNER_OS: "Linux", HOSTED: String(hosted), RUNNER_TEMP: temp, BASH_ENV: fakes.functions });
  const calls = await fakes.readCallsAsync();
  return { status: result.status, calls: calls.map(t => t.replaceAll(temp, "$RUNNER_TEMP")), programs: await fakes.readProgramsAsync(), output: result.output };
}

describe("package-app.yml's Linux steps", () => {
  it("smokes the Debian package and then the AppImage on a GitHub-hosted runner", async () => {
    const result = await runAsync(SMOKE, SMOKE_FAKES, true);

    assert.equal(result.status, 0);
    assert.deepEqual(result.calls.filter(t => t.startsWith("xvfb-run")), [`${SCREEN} -- --deb --require-sandbox`, SCREEN, `${SCREEN} -- --no-sandbox`]);
    assert.ok(!result.output.includes(SKIPPED));
  });

  it("requires the AppImage's fallback on a GitHub-hosted runner where AppArmor refuses unprivileged user namespaces", async () => {
    const result = await runAsync(SMOKE, { ...SMOKE_FAKES, "sysctl": "echo 1" }, true);

    assert.equal(result.status, 0);
    assert.deepEqual(result.calls.filter(t => t.startsWith("xvfb-run")), [`${SCREEN} -- --deb --require-sandbox`, `${SCREEN} -- --require-fallback`, `${SCREEN} -- --no-sandbox`]);
    assert.ok(!result.output.includes(SANDBOX_PROFILE), result.output);
  });

  it("requires the sandbox on a self-hosted runner, whose AppArmor profile gives the AppImage a user namespace, whatever the setting", async () => {
    for (const setting of ["echo 1", "echo 0"]) {
      const result = await runAsync(SMOKE, { ...SMOKE_FAKES, "sysctl": setting }, false);

      assert.equal(result.status, 0);
      assert.deepEqual(result.calls.filter(t => t.startsWith("xvfb-run")), [`${SCREEN} -- --require-sandbox`, `${SCREEN} -- --no-sandbox`]);
      assert.ok(result.output.includes(SANDBOX_PROFILE), result.output);
    }
  });

  it("skips only the Debian package's smoke on a self-hosted runner and says so", async () => {
    const result = await runAsync(SMOKE, SMOKE_FAKES, false);

    assert.equal(result.status, 0);
    assert.deepEqual(result.calls.filter(t => t.startsWith("xvfb-run")), [`${SCREEN} -- --require-sandbox`, `${SCREEN} -- --no-sandbox`]);
    assert.ok(result.output.includes(SKIPPED), result.output);
  });

  it("fails naming xvfb when the runner has no xvfb-run", async () => {
    const result = await runAsync(SMOKE, { "sysctl": "echo 0" }, false);

    assert.equal(result.status, 1);
    assert.deepEqual(result.calls, []);
    assert.ok(result.output.includes("::error::xvfb-run is missing on this runner; install the xvfb package on it."), result.output);
  });

  it("fails naming an installed libfuse2 on a self-hosted runner without running sudo", async () => {
    const result = await runAsync(LIBFUSE, libfuseFakes(true), false, LIBFUSE_PROGRAMS);

    assert.equal(result.status, 1);
    assert.ok(!result.calls.some(t => t.startsWith("sudo")), result.calls.join("\n"));
    assert.ok(result.output.includes("::error::libfuse2 is installed on this self-hosted runner, which has no root to remove it; remove it from the runner's image."), result.output);
  });

  it("removes an installed libfuse2 with sudo on a GitHub-hosted runner", async () => {
    const result = await runAsync(LIBFUSE, libfuseFakes(true), true, LIBFUSE_PROGRAMS);

    assert.equal(result.status, 0);
    assert.deepEqual(result.calls.filter(t => t.startsWith("sudo")), ["sudo apt-get -o DPkg::Lock::Timeout=60 remove -y libfuse2"]);
  });

  it("passes without sudo on a self-hosted runner without libfuse2", async () => {
    const result = await runAsync(LIBFUSE, libfuseFakes(false), false, LIBFUSE_PROGRAMS);

    assert.equal(result.status, 0);
    assert.ok(!result.calls.some(t => t.startsWith("sudo")), result.calls.join("\n"));
    assert.ok(result.output.includes("libfuse2 is not installed."), result.output);
    assert.deepEqual(result.programs, ["grep", "grep", "grep"]);
  });
});
