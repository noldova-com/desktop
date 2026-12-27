/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { writeFile } from "node:fs/promises";
import path from "node:path";

import { FolderCreation } from "../../src/services/files/folder-creation.js";
import { ProcessResult } from "../../src/models/processes/process-result.js";
import { Resources } from "../../src/resources.js";
import { FolderFixture } from "./folder.fixture.js";

export class VisualStudioFixture {
  public readonly root: string;
  public readonly programs: string;
  public readonly environment: NodeJS.ProcessEnv;

  private constructor(root: string) {
    this.root = root;
    this.programs = path.join(root, "programs");
    this.environment = { [Resources.windowsProgramsVariable]: this.programs, npm_execpath: path.join(root, "npm", "npm-cli.js") };
  }

  public static async createAsync(): Promise<VisualStudioFixture> {
    const studio = new VisualStudioFixture(await FolderCreation.createTemporaryAsync("visual-studio-"));
    await studio.writeAsync("vswhere", "programs", ...Resources.visualStudioLocatorSegments);
    await studio.writeAsync("14.50.1", "studio", ...Resources.visualStudioCompilerVersionSegments);
    await studio.writeAsync("header", "programs", ...Resources.windowsKitsSegments, "10.0.26100.0", "um.h");
    await studio.writeAsync(JSON.stringify({ version: "12.1.0" }), "node_modules", "node-gyp", "package.json");
    return studio;
  }

  public get listing(): ProcessResult {
    return new ProcessResult(0, JSON.stringify([{ installationPath: path.join(this.root, "studio") }, { installationPath: path.join(this.root, "without-compiler") }]), "");
  }

  public async writeAsync(text: string, ...segments: readonly string[]): Promise<void> {
    const file = path.join(this.root, ...segments);
    await FolderFixture.ensureAsync(path.dirname(file));
    await writeFile(file, text);
  }
}
