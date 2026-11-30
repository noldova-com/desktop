/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import "@noldova/context.core";

import { Resources } from "../resources.ts";
import { UiWorkflowsResources } from "../ui-workflows.resources.ts";
import { UiWorkflowsFolderFixture } from "./fixtures/ui-workflows-folder.fixture.ts";

function formatBuilds(folder: UiWorkflowsFolderFixture): readonly string[] {
  return UiWorkflowsResources.builds.map(t => folder.format(process.execPath, [Resources.buildCommandLineSegments.join("/"), Resources.buildCommand, ...t.buildArguments]));
}

function formatRun(folder: UiWorkflowsFolderFixture, filter: string): readonly string[] {
  return [
    folder.format(process.execPath, [UiWorkflowsResources.typeScriptCli.join("/"), UiWorkflowsResources.projectOption, UiWorkflowsResources.endToEndProject]),
    folder.format(process.execPath, [UiWorkflowsResources.playwrightCli.join("/"), UiWorkflowsResources.testCommand, UiWorkflowsResources.configOption, UiWorkflowsResources.playwrightConfig, filter])
  ];
}

describe("the UI workflows' build-only run", () => {
  it("builds the test build and every variant, a spec's own too, each within its limit, and prepares the development binary without a type check or a spec, so a later run of one spec that requires current builds builds nothing, as a flake proof's runs after its prepare step", async () => {
    await using folder = await UiWorkflowsFolderFixture.createAsync();

    const exitCode = await folder.runWorkflowsAsync([UiWorkflowsResources.buildOnly]);
    const output = folder.readOutput();
    const built = [...folder.ran];
    const limits = [...folder.timeouts];
    const prepared = folder.binary.prepared;
    const laterExitCode = await folder.runWorkflowsAsync(["a.spec.ts:12", UiWorkflowsResources.requireCurrent]);

    assert.deepEqual([exitCode, output, prepared], [0, UiWorkflowsResources.building, 1]);
    assert.deepEqual(built, formatBuilds(folder));
    assert.deepEqual(limits, UiWorkflowsResources.builds.map(() => UiWorkflowsResources.buildOnlyTimeout));
    assert.deepEqual([laterExitCode, folder.readOutput()], [0, UiWorkflowsResources.current]);
    assert.deepEqual(folder.ran.slice(built.length), formatRun(folder, "a.spec.ts:12"));
  });

  it("stops at a build that doesn't end within its limit, names that build, builds nothing after it and prepares no binary", async () => {
    await using folder = await UiWorkflowsFolderFixture.createAsync();
    const stalled = UiWorkflowsResources.builds.at(1);
    assert.ok(stalled);
    folder.stalled = stalled;

    const exitCode = await folder.runWorkflowsAsync([UiWorkflowsResources.buildOnly]);

    assert.equal(exitCode, Resources.failedExitCode);
    assert.equal(folder.readOutput(), UiWorkflowsResources.building + UiWorkflowsResources.formatBuildTimedOut(stalled.buildArguments));
    assert.deepEqual(folder.ran, formatBuilds(folder).slice(0, 2));
    assert.equal(folder.binary.prepared, 0);
  });
});
