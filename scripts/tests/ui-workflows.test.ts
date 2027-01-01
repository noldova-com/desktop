/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";

import "@noldova/context.core";

import { Resources } from "../resources.ts";
import { UiWorkflowsResources } from "../ui-workflows.resources.ts";
import { UiWorkflowsFolderFixture } from "./fixtures/ui-workflows-folder.fixture.ts";

function formatBuilds(folder: UiWorkflowsFolderFixture): readonly string[] {
  return UiWorkflowsResources.builds.map(t => folder.format(process.execPath, [Resources.buildCommandLineSegments.join("/"), Resources.buildCommand, ...t.buildArguments]));
}

function formatRun(folder: UiWorkflowsFolderFixture, ...filters: readonly string[]): readonly string[] {
  return [
    folder.format(process.execPath, [UiWorkflowsResources.typeScriptCli.join("/"), UiWorkflowsResources.projectOption, UiWorkflowsResources.endToEndProject]),
    folder.format(process.execPath, [UiWorkflowsResources.playwrightCli.join("/"), UiWorkflowsResources.testCommand, UiWorkflowsResources.configOption, UiWorkflowsResources.playwrightConfig, ...filters])
  ];
}

describe("the Windows test app's Start menu entry", () => {
  for (const own of [true, false]) {
    it(own ? "cleans up after an interrupted run and again after the full run" : "keeps another program's entry of the same name", async () => {
      await using folder = await UiWorkflowsFolderFixture.createAsync();
      const program = folder.binary.program;
      const shortcut = path.join(folder.root, "Microsoft", "Windows", "Start Menu", "Programs", "Sample App.lnk");
      const target = own ? program : path.join(folder.root, "other", "Sample App.exe");
      await mkdir(path.dirname(shortcut), { recursive: true });
      await writeFile(shortcut, target);
      folder.shortcut = shortcut;
      folder.createdTarget = own ? program : null;

      assert.equal(await folder.runWorkflowsAsync([]), 0);

      assert.equal(folder.hadShortcutAtLaunch, !own);
      assert.equal(folder.modules, "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\Modules;D:\\Modules");
      if (own)
        assert.equal(existsSync(shortcut), false);
      else
        assert.equal(await readFile(shortcut, "utf8"), target);
    });
  }
});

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

describe("the UI workflows' shards", () => {
  it("gives Playwright a shard's spec files, split by their measured time, and says which", async () => {
    await using folder = await UiWorkflowsFolderFixture.createAsync();
    await folder.addSpecsAsync(["quit.spec.ts", "tray-quit.spec.ts", "web-views.spec.ts", "fixtures/run-setup.ts"]);

    const exitCode = await folder.runWorkflowsAsync(["--shard=2/2"]);
    const specs = ["quit.spec.ts", "tray-quit.spec.ts"];

    assert.equal(exitCode, 0);
    assert.ok(folder.readOutput().startsWith(UiWorkflowsResources.formatShard(2, 2, specs)));
    assert.deepEqual(folder.ran.slice(-2), formatRun(folder, ...specs.map(t => UiWorkflowsResources.formatSpecFilter(t))));
  });

  it("leaves the split to Playwright when the run names its specs, or for every shard when there are fewer files than shards", async () => {
    await using folder = await UiWorkflowsFolderFixture.createAsync();
    await folder.addSpecsAsync(["quit.spec.ts"]);

    await folder.runWorkflowsAsync(["--shard=1/2", "quit.spec.ts"]);
    const named = folder.ran.slice(-2);
    const few: (readonly string[])[] = [];
    for (const shard of ["--shard=1/2", "--shard=2/2"]) {
      await folder.runWorkflowsAsync([shard]);
      few.push(folder.ran.slice(-2));
    }

    assert.deepEqual(named, formatRun(folder, "--shard=1/2", UiWorkflowsResources.formatSpecFilter("quit.spec.ts")));
    assert.deepEqual(few, [formatRun(folder, "--shard=1/2"), formatRun(folder, "--shard=2/2")]);
  });

  for (const shard of ["--shard=1/1", "--shard=2/5"])
    it(`gives Playwright only the files a run with ${shard} names, and a part of a name or a line as it came`, async () => {
      await using folder = await UiWorkflowsFolderFixture.createAsync();
      const specs = ["quit.spec.ts", "tray-quit.spec.ts", "nested/quit.spec.ts"];
      await folder.addSpecsAsync(specs);
      const paths = specs.map(t => `C:\\repo\\${UiWorkflowsResources.specFolder}${t}`.replaceAll("/", "\\"));

      await folder.runWorkflowsAsync([shard, "quit.spec.ts"]);
      const named = folder.ran.slice(-2);
      await folder.runWorkflowsAsync([shard, "quit", "quit.spec.ts:12"]);

      const filter = UiWorkflowsResources.formatSpecFilter("quit.spec.ts");
      assert.deepEqual(named, formatRun(folder, shard, filter));
      assert.deepEqual(paths.filter(t => new RegExp(filter, "gi").test(t)), paths.slice(0, 1));
      assert.deepEqual(folder.ran.slice(-2), formatRun(folder, shard, "quit", "quit.spec.ts:12"));
    });

  it("leaves the value of an option as it came, also when it is a file's name, beside a file the run names", async () => {
    await using folder = await UiWorkflowsFolderFixture.createAsync();
    await folder.addSpecsAsync(["quit.spec.ts", "tray-quit.spec.ts"]);
    const filter = UiWorkflowsResources.formatSpecFilter("quit.spec.ts");

    for (const option of ["-g", "--grep", "--grep-invert"]) {
      await folder.runWorkflowsAsync(["quit.spec.ts", option, "quit.spec.ts"]);
      assert.deepEqual(folder.ran.slice(-2), formatRun(folder, filter, option, "quit.spec.ts"));
      await folder.runWorkflowsAsync([option, "quit.spec.ts", "quit.spec.ts"]);
      assert.deepEqual(folder.ran.slice(-2), formatRun(folder, option, "quit.spec.ts", filter));
    }
    await folder.runWorkflowsAsync(["--grep=quit.spec.ts", "quit.spec.ts"]);
    assert.deepEqual(folder.ran.slice(-2), formatRun(folder, "--grep=quit.spec.ts", filter));
  });

  it("leaves a shard past the last one to Playwright, which refuses it, rather than running every spec", async () => {
    await using folder = await UiWorkflowsFolderFixture.createAsync();
    await folder.addSpecsAsync(["quit.spec.ts", "tray-quit.spec.ts", "web-views.spec.ts", "docking.spec.ts"]);

    await folder.runWorkflowsAsync(["--shard=4/3"]);

    assert.deepEqual(folder.ran.slice(-2), formatRun(folder, "--shard=4/3"));
  });
});
