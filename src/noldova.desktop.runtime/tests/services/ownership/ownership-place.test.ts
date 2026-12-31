/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, rename } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { DataDirectory } from "@noldova/desktop.runtime";

import { OwnershipPlace } from "../../../src/services/ownership/ownership-place.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";

@TestClass
export class OwnershipPlaceTests {
  @TestMethod
  public async isCurrentOnlyWhileTheFolderAndTheOwnershipFileAreTheOnesItFound(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(path.join(folder.path, "data"));
    const aside = path.join(folder.path, "aside");
    const outcomes: boolean[] = [];

    const place = await OwnershipPlace.readAsync(directory);
    outcomes.push(await place.isCurrentAsync());
    await rename(directory.ownershipDatabase, path.join(folder.path, "aside.sqlite"));
    outcomes.push(await place.isCurrentAsync());
    await OwnershipPlace.readAsync(directory);
    outcomes.push(await place.isCurrentAsync());
    await rename(directory.root, aside);
    outcomes.push(await place.isCurrentAsync());
    await mkdir(directory.root);
    await rename(path.join(folder.path, "aside.sqlite"), directory.ownershipDatabase);
    outcomes.push(await place.isCurrentAsync());

    Assert.areEqual("true,false,false,false,false", outcomes.join());
  }
}
