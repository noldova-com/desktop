/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { TemporaryFolderFixture } from "../../src/testing/models/temporary-folder-fixture.js";

export class QuickExitFixture implements AsyncDisposable {
  private readonly folder: TemporaryFolderFixture;

  public static readonly limit: number = 1_000;

  public readonly entryPath: string;

  private constructor(folder: TemporaryFolderFixture) {
    this.folder = folder;
    this.entryPath = path.join(folder.path, "quick-exit.mjs");
  }

  public static async createAsync(runtimeEntryPath: string): Promise<QuickExitFixture> {
    const fixture = new QuickExitFixture(await TemporaryFolderFixture.createAsync("nol-exit-"));
    const program = pathToFileURL(path.join(path.dirname(runtimeEntryPath), "runtime-program.js")).href;
    await writeFile(fixture.entryPath, `import { RuntimeProgram } from ${JSON.stringify(program)}; void RuntimeProgram.runAsync(${QuickExitFixture.limit});`);
    return fixture;
  }

  public [Symbol.asyncDispose](): Promise<void> {
    return this.folder[Symbol.asyncDispose]();
  }
}
