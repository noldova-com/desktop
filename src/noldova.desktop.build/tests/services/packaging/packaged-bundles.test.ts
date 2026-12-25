/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { BuildException } from "../../../src/exceptions/build.exception.js";
import { PackagedBundles } from "../../../src/services/packaging/packaged-bundles.js";
import { TemporaryFolderFixture } from "../../fixtures/temporary-folder.fixture.js";

@TestClass
export class PackagedBundlesTests {
  @TestMethod
  public async countsTheSourcesThatEachPackageHoldsOnce(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync("packaged-bundles-");
    const archive = await PackagedBundlesTests.writeAsync(folder.path, new Map([["up", new Map([["a.js.map", ["src/a.ts", "src/b.ts"]], ["c.js.map", ["src/c.ts"]]])],
      ["down", new Map([["a.js.map", ["src/a.ts"]]])]]));

    Assert.areEqual("The installed package holds each of its 4 source files with a map once, from 2 of the company's packages.", await PackagedBundles.verifyAsync(archive));
  }

  @TestMethod
  public async refusesASourceThatTwoFilesOfAPackageHold(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync("packaged-bundles-");
    const archive = await PackagedBundlesTests.writeAsync(folder.path, new Map([["up", new Map([["a.js.map", ["src/a.ts"]], ["b.js.map", ["src/b.ts", "src/a.ts"]]])]]));

    const error = await Assert.throwsAsync(() => PackagedBundles.verifyAsync(archive), BuildException);

    Assert.areEqual(`The installed ${archive} holds two copies of src/a.ts, in node_modules/@noldova/up/a.js.map and node_modules/@noldova/up/b.js.map; two copies share no state, and instanceof fails between them.`,
      error.message);
  }

  private static async writeAsync(folder: string, packages: ReadonlyMap<string, ReadonlyMap<string, readonly string[]>>): Promise<string> {
    const texts: string[] = [];
    const scope: Record<string, object> = {};
    for (const [name, maps] of packages) {
      const files: Record<string, object> = {};
      for (const [file, sources] of maps) {
        const text = JSON.stringify({ version: 3, sources, names: [], mappings: "" });
        files[file] = { size: text.length, offset: String(texts.join(String.empty).length) };
        texts.push(text);
      }
      scope[name] = { files };
    }
    const header = Buffer.from(JSON.stringify({ files: { "node_modules": { files: { "@noldova": { files: scope } } } } }));
    const sizes = Buffer.alloc(16);
    [4, header.length + 8, header.length + 4, header.length].forEach((t, index) => sizes.writeUInt32LE(t, index * 4));
    const archive = path.join(folder, "app.asar");
    await writeFile(archive, Buffer.concat([sizes, header, Buffer.from(texts.join(String.empty))]));
    return archive;
  }
}
