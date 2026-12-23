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

import { UiWorkflowBuild } from "../ui-workflow-build.ts";
import { UiWorkflowsResources } from "../ui-workflows.resources.ts";

const VARIANT = new UiWorkflowBuild(["--test", "--output", "_build/variants/a"], ["_build", "variants", "a"]);
const SPEC_VARIANT = new UiWorkflowBuild(["--test", "--document-tabs", "--output", "_build/variants/b"], ["_build", "variants", "b"], "b.spec.ts");
const WINDOW = new UiWorkflowBuild(["--test"], ["_build", "window"]);
const BUILDS = [VARIANT, SPEC_VARIANT, WINDOW];

function choose(listing: string | null, built: readonly UiWorkflowBuild[] = []): readonly UiWorkflowBuild[] {
  return UiWorkflowBuild.choose(BUILDS, listing, t => built.includes(t));
}

describe("the UI workflows' builds", () => {
  it("builds a spec's variant when the run lists that spec, keeping the order with the test build last", () => {
    assert.deepEqual(choose("Listing tests:\n  a.spec.ts:4:3 › a\n  b.spec.ts:12:5 › b\nTotal: 2 tests in 2 files\n"), BUILDS);
  });

  it("leaves a spec's variant out when the run, such as another shard, doesn't list that spec", () => {
    assert.deepEqual(choose("Listing tests:\n  a.spec.ts:4:3 › a\n  ab.spec.ts:7:3 › ab\nTotal: 2 tests in 2 files\n"), [VARIANT, WINDOW]);
  });

  it("keeps a spec's variant that is already built, so a run of other specs doesn't make the record stale", () => {
    assert.deepEqual(choose(String.empty, [SPEC_VARIANT]), BUILDS);
  });

  it("finds a listed spec in a folder, on Windows paths too", () => {
    assert.deepEqual([choose("  nested/b.spec.ts:3:1 › b\n"), choose("  nested\\b.spec.ts:3:1 › b\n")], [BUILDS, BUILDS]);
  });

  it("builds every spec's variant when Playwright couldn't list the run's specs, as before the first build", () => {
    assert.deepEqual(choose(null), BUILDS);
  });

  it("builds every variant without a spec of its own in every run", () => {
    assert.deepEqual(choose(String.empty), [VARIANT, WINDOW]);
  });

  it("names the one spec each variant but no-modules serves and ends with the test build, which writes the window's product file back for the app as it is", () => {
    assert.deepEqual(UiWorkflowsResources.builds.map(t => [t.spec, t.output.join("/")]), [
      [null, "_build/variants/no-modules"],
      ["docking.spec.ts", "_build/variants/without-clock"],
      ["updates.spec.ts", "_build/variants/update-feed"],
      ["title-bar-document-tabs.spec.ts", "_build/variants/document-tabs"],
      ["title-bar-browser-tabs.spec.ts", "_build/variants/browser-tabs"],
      [null, "_build/window"]
    ]);
    assert.deepEqual(UiWorkflowsResources.builds.at(-1)?.buildArguments, ["--test"]);
  });
});
