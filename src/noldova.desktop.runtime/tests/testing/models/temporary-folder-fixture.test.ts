/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync, statSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { TemporaryFolderFixture } from "@noldova/desktop.runtime/testing";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

@TestClass
export class TemporaryFolderFixtureTests {
  @TestMethod
  public async makesAFolderNamedByItsPrefixUnderTheTemporaryFolder(): Promise<void> {
    await using standard = await TemporaryFolderFixture.createAsync();
    await using named = await TemporaryFolderFixture.createAsync("notes-export-");

    Assert.areEqual(JSON.stringify([tmpdir(), tmpdir()]), JSON.stringify([path.dirname(standard.path), path.dirname(named.path)]));
    Assert.isTrue(/^noldova-test-[A-Za-z0-9]{6}$/.test(path.basename(standard.path)), standard.path);
    Assert.isTrue(/^notes-export-[A-Za-z0-9]{6}$/.test(path.basename(named.path)), named.path);
    Assert.isTrue(statSync(standard.path).isDirectory() && statSync(named.path).isDirectory());
  }

  @TestMethod
  public async removesTheFolderAndEverythingInItWhenDisposed(): Promise<void> {
    const fixture = await TemporaryFolderFixture.createAsync();
    await mkdir(path.join(fixture.path, "logs"));
    await writeFile(path.join(fixture.path, "logs", "runtime.log"), "Started.");

    await fixture[Symbol.asyncDispose]();
    await fixture[Symbol.asyncDispose]();

    Assert.isFalse(existsSync(fixture.path));
  }
}
