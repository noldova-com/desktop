/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { readdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { Writable } from "node:stream";

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { ProcessResult } from "../../../src/models/processes/process-result.js";
import { Resources } from "../../../src/resources.js";
import { KeptAddons } from "../../../src/services/packages/kept-addons.js";
import { NodeGyp } from "../../../src/services/toolchain/node-gyp.js";
import { VisualStudio } from "../../../src/services/toolchain/visual-studio.js";
import { RecordingRunnerFixture } from "../../fixtures/recording-runner.fixture.js";
import { VisualStudioFixture } from "../../fixtures/visual-studio.fixture.js";

@TestClass
export class KeptAddonsTests {
  private static readonly TARGET: string = "win32-x64";

  @TestMethod
  public opensOnlyWithAFolderAndNeverInGitHubActions(): void {
    const open = (environment: NodeJS.ProcessEnv): boolean => {
      const runner = new RecordingRunnerFixture();
      return KeptAddons.open(environment, new NodeGyp(runner, environment), new VisualStudio(runner, environment)) !== null;
    };

    Assert.isTrue(open({ [Resources.keptAddonsVariable]: "kept" }));
    Assert.isFalse(open({}));
    Assert.isFalse(open({ [Resources.keptAddonsVariable]: "" }));
    Assert.isFalse(open({ [Resources.keptAddonsVariable]: "kept", [Resources.githubActionsVariable]: "true" }));
  }

  @TestMethod
  public async givesEachChangeOfWhatAnAddonCompilesWithAKeyOfItsOwnAsync(): Promise<void> {
    await KeptAddonsTests.runAsync(async studio => {
      const identifyAsync = (target: string = KeptAddonsTests.TARGET, environment: NodeJS.ProcessEnv = {}): Promise<string | null> =>
        KeptAddonsTests.create(studio, [], environment).identifyAsync(target, path.join(studio.root, "addon.c"), path.join(studio.root, "binding.gyp"));
      const first = await identifyAsync();
      const again = await identifyAsync(KeptAddonsTests.TARGET, { NOLDOVA_RUN: "another", PATH: "elsewhere" });
      const keys = [first, await identifyAsync("win32-arm64"), await identifyAsync(KeptAddonsTests.TARGET, { CL: "/O1" }), await identifyAsync(KeptAddonsTests.TARGET, { npm_config_msvs_version: "2022" })];
      for (const segments of [["addon.c"], ["binding.gyp"], ["studio", ...Resources.visualStudioCompilerVersionSegments],
        ["programs", ...Resources.windowsKitsSegments, "10.0.28000.0", "um.h"], ["node_modules", "node-gyp", "package.json"]]) {
        await studio.writeAsync(JSON.stringify({ version: "changed" }), ...segments);
        keys.push(await identifyAsync());
      }

      Assert.areEqual(first, again);
      Assert.isFalse(keys.includes(null));
      Assert.areEqual(9, new Set(keys).size);
    });
  }

  @TestMethod
  public async givesNoKeyAndSaysWhyWhenTheToolsCannotBeReadAsync(): Promise<void> {
    await KeptAddonsTests.runAsync(async studio => {
      const written: string[] = [];

      const key = await KeptAddonsTests.create(studio, written, {}, new ProcessResult(1, "refused", "")).identifyAsync(KeptAddonsTests.TARGET, path.join(studio.root, "addon.c"),
        path.join(studio.root, "binding.gyp"));

      Assert.isNull(key);
      Assert.isTrue(written.join("").startsWith("What addon.c compiles with couldn't be read, so it is compiled afresh and not kept: "), written.join(""));
      Assert.isTrue(written.join("").includes(Resources.formatVisualStudioLocatorFailed(1, "refused")), written.join(""));
    });
  }

  @TestMethod
  public async givesBackWhatItKeptUnderItsKeyAloneAsync(): Promise<void> {
    await KeptAddonsTests.runAsync(async studio => {
      const written: string[] = [];
      const kept = KeptAddonsTests.create(studio, written);
      const built = path.join(studio.root, "built.node");
      const taken = path.join(studio.root, "taken.node");
      await studio.writeAsync("compiled", "built.node");

      const before = await kept.takeAsync("key", taken);
      await kept.keepAsync("key", built);
      const isTaken = await kept.takeAsync("key", taken);
      const other = await kept.takeAsync("other", path.join(studio.root, "other.node"));

      Assert.isFalse(before);
      Assert.isTrue(isTaken);
      Assert.isFalse(other);
      Assert.areEqual("compiled", await readFile(taken, "utf8"));
      Assert.areEqual("key", (await readdir(path.join(studio.root, "kept"))).join());
      Assert.areEqual("", written.join(""));
    });
  }

  @TestMethod
  public async refusesAChangedFileAndReplacesItAsync(): Promise<void> {
    await KeptAddonsTests.runAsync(async studio => {
      const kept = KeptAddonsTests.create(studio, []);
      const built = path.join(studio.root, "built.node");
      const taken = path.join(studio.root, "taken.node");
      await studio.writeAsync("compiled", "built.node");
      await kept.keepAsync("key", built);
      await studio.writeAsync("damaged", "kept", "key", Resources.keptAddonFile);

      const damaged = await kept.takeAsync("key", taken);
      await kept.keepAsync("key", built);
      const replaced = await kept.takeAsync("key", taken);

      Assert.isFalse(damaged);
      Assert.isTrue(replaced);
      Assert.areEqual("compiled", await readFile(taken, "utf8"));
    });
  }

  @TestMethod
  public async saysSoAndGoesOnWhenItCannotKeepAnAddonAsync(): Promise<void> {
    await KeptAddonsTests.runAsync(async studio => {
      const written: string[] = [];
      await studio.writeAsync("a file where the folder belongs", "kept");

      await KeptAddonsTests.create(studio, written).keepAsync("key", path.join(studio.root, "addon.c"));

      Assert.isTrue(written.join("").startsWith(`addon.c was compiled but couldn't be kept in ${path.join(studio.root, "kept")}: `), written.join(""));
      Assert.isFalse(existsSync(path.join(studio.root, "kept", "key")));
    });
  }

  private static create(studio: VisualStudioFixture, written: string[], environment: NodeJS.ProcessEnv = {}, listing: ProcessResult = studio.listing): KeptAddons {
    const runner = new RecordingRunnerFixture(listing);
    const log = new Writable({
      write: (chunk: Buffer, _: BufferEncoding, done: () => void): void => {
        written.push(String(chunk));
        done();
      }
    });
    const settings = { ...studio.environment, ...environment };
    return new KeptAddons(path.join(studio.root, "kept"), new NodeGyp(runner, settings), new VisualStudio(runner, settings), settings, log);
  }

  private static async runAsync(testAsync: (studio: VisualStudioFixture) => Promise<void>): Promise<void> {
    const studio = await VisualStudioFixture.createAsync();
    try {
      await studio.writeAsync("source", "addon.c");
      await studio.writeAsync("{}", "binding.gyp");
      await testAsync(studio);
    }
    finally {
      await rm(studio.root, { recursive: true, force: true });
    }
  }
}
