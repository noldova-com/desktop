/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";

import { PackageTarget } from "../../src/noldova.desktop.build/src/models/packaging/package-target.ts";
import { CommandFakesFixture } from "./fixtures/command-fakes.fixture.ts";
import { WorkflowStepFixture } from "./fixtures/workflow-step.fixture.ts";

const READ = WorkflowStepFixture.readRun("package-app.yml", "Read the product's name in its release files");
const CHECK = WorkflowStepFixture.readRun("package-app.yml", "Check the release files");

describe("package-app.yml's release files", () => {
  it("finds the packages by the name the build gives them, for an app's name with and without a space", async () => {
    for (const name of ["TeamRun", "Noldova Browser", ".Notes", "Sample & App (2)", "Caf\u00e9 Notes"]) {
      await using fakes = await CommandFakesFixture.createAsync({ "npm": `printf '%s\\n' '${JSON.stringify(name)}'` });
      const output = path.join(fakes.folder, "output.txt");
      const packages = path.join(fakes.folder, "packages");
      const files = new PackageTarget("linux", "x64").listFileNames(name, "1.2.3");
      await mkdir(packages);
      for (const file of files) {
        await writeFile(path.join(packages, file), "package");
        await writeFile(path.join(packages, `${file}.sha256`), "checksum");
      }
      await writeFile(path.join(packages, "latest-linux-x64.yml"), "update");

      const read = await WorkflowStepFixture.runAsync(READ, fakes.folder, fakes.bin, { GITHUB_OUTPUT: output });
      const product = (await readFile(output, "utf8")).replace("name=", "").trim();
      const check = await WorkflowStepFixture.runAsync(CHECK, packages, fakes.bin, { PRODUCT: product, TARGET: "linux-x64" });

      assert.equal(read.status, 0, read.output);
      assert.equal(check.status, 0, `${name}: ${check.output}`);
      assert.ok(files.every(t => check.output.includes(t)), check.output);
    }
  });
});
