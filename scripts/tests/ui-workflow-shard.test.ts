/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { existsSync, globSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

import "@noldova/context.core";

import { UiWorkflowBuild } from "../ui-workflow-build.ts";
import { UiWorkflowShard } from "../ui-workflow-shard.ts";
import { UiWorkflowsResources } from "../ui-workflows.resources.ts";

function split(count: number, specs: readonly string[], seconds: ReadonlyMap<string, number>, builds: readonly UiWorkflowBuild[] = []): readonly (readonly string[])[] {
  return Array.from({ length: count }, (_, i) => UiWorkflowShard.find([`--shard=${i + 1}/${count}`])?.choose(specs, seconds, builds) ?? []);
}

describe("a shard of the UI workflows", () => {
  it("gives the slowest file a shard of its own when the others take as long together", () => {
    const seconds = new Map([["a.spec.ts", 90], ["b.spec.ts", 40], ["c.spec.ts", 30], ["d.spec.ts", 20]]);

    assert.deepEqual(split(2, [...seconds.keys()], seconds), [["a.spec.ts"], ["b.spec.ts", "c.spec.ts", "d.spec.ts"]]);
  });

  it("counts a file without a measured time as one of the short ones, and a variant's build with the spec it is made for", () => {
    const seconds = new Map([["a.spec.ts", 25]]);
    const build = new UiWorkflowBuild(["--test"], ["_build", "variants", "z"], "z.spec.ts");

    assert.deepEqual(split(2, ["a.spec.ts", "b.spec.ts", "z.spec.ts"], seconds, [build]), [["z.spec.ts"], ["a.spec.ts", "b.spec.ts"]]);
  });

  it("gives every shard the same split whatever the order of the files", () => {
    const specs = ["a.spec.ts", "b.spec.ts", "c.spec.ts", "d.spec.ts"];

    assert.deepEqual(split(2, specs, new Map()), split(2, specs.toReversed(), new Map()));
  });

  it("runs each of the repository's spec files in exactly one of three shards, and each measured file still exists", () => {
    const specs = globSync("**/*.spec.ts", { cwd: UiWorkflowsResources.endToEndProject }).map(t => t.split(path.sep).join(path.posix.sep)).sort();

    assert.ok(specs.length > 3);
    assert.deepEqual(split(3, specs, UiWorkflowsResources.specSeconds, UiWorkflowsResources.builds).flat().toSorted(), specs);
    assert.deepEqual([...UiWorkflowsResources.specSeconds.keys()].filter(t => !existsSync(path.join(UiWorkflowsResources.endToEndProject, t))), []);
  });

  it("matches only the named file, on Windows paths too", () => {
    const filter = new RegExp(UiWorkflowsResources.formatSpecFilter("nested/quit.spec.ts"), "gi");
    const found = ["/repo/nested/quit.spec.ts", "C:\\repo\\nested\\quit.spec.ts", "/repo/nested/tray-quit.spec.ts", "/repo/nested/quit.spec.tsx"].filter(t => t.search(filter) >= 0);

    assert.deepEqual(found, ["/repo/nested/quit.spec.ts", "C:\\repo\\nested\\quit.spec.ts"]);
  });

  for (const names of [[], ["--shard=1/1"], ["--shard=0/3"], ["quit.spec.ts"], ["--shard=1/3", "quit.spec.ts"], ["--shard=1/3", "--headed"]])
    it(`is none for ${JSON.stringify(names)}`, () => {
      assert.equal(UiWorkflowShard.find(names), null);
    });
});
