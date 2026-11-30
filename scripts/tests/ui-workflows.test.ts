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
  it("builds the test build and every variant, a spec's own too, and prepares the development binary, then runs no type check and no spec", async () => {
    await using folder = await UiWorkflowsFolderFixture.createAsync();

    const exitCode = await folder.runWorkflowsAsync([UiWorkflowsResources.buildOnly]);

    assert.equal(exitCode, 0);
    assert.equal(folder.readOutput(), UiWorkflowsResources.building);
    assert.deepEqual(folder.ran, formatBuilds(folder));
    assert.equal(folder.binary.prepared, 1);
    assert.deepEqual(folder.captured.filter(t => t.includes(UiWorkflowsResources.testCommand)), []);
  });

  it("leaves the builds current for a later run of one spec, which builds nothing before its type check and its spec, as a flake proof's runs after its prepare step", async () => {
    await using folder = await UiWorkflowsFolderFixture.createAsync();
    await folder.runWorkflowsAsync([UiWorkflowsResources.buildOnly]);
    folder.readOutput();
    const built = folder.ran.length;

    const exitCode = await folder.runWorkflowsAsync(["a.spec.ts:12"]);

    assert.equal(exitCode, 0);
    assert.equal(folder.readOutput(), UiWorkflowsResources.current);
    assert.deepEqual(folder.ran.slice(built), formatRun(folder, "a.spec.ts:12"));
  });
});
