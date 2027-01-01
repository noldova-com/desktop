/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { chmod, mkdir, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { LibraryFiles } from "../../../src/services/terminal-host/library-files.js";
import { ArchivedCopyFixture } from "../../fixtures/archived-copy.fixture.js";
import { SocketFolderFixture } from "../../fixtures/socket-folder.fixture.js";

@TestClass
export class LibraryFilesTests {
  @TestMethod
  public async takesACopyThatIsNoLongerThereForNoCopy(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-lf-");
    const root = path.join(folder.path, "source");
    await mkdir(root);
    await writeFile(path.join(root, "index.js"), "exports.spawn = () => undefined;\n");
    const files = await LibraryFiles.readAsync(root, "file:///pty/index.js");
    await files.copyAsync(path.join(folder.path, "copy"));

    Assert.isTrue(await files.isCopiedToAsync(path.join(folder.path, "copy")));
    Assert.isFalse(await files.isCopiedToAsync(path.join(folder.path, "gone")));
  }

  @TestMethod
  public async takesACopyWithAnotherNameOrAFolderInAFilesPlaceForNoCopy(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-lf-");
    const root = path.join(folder.path, "source");
    const copy = path.join(folder.path, "copy");
    await mkdir(root);
    await writeFile(path.join(root, "index.js"), "exports.spawn = () => undefined;\n");
    const files = await LibraryFiles.readAsync(root, "file:///pty/index.js");
    await files.copyAsync(copy);
    Assert.isTrue(await files.isCopiedToAsync(copy));

    await rename(path.join(copy, "index.js"), path.join(copy, "other.js"));
    Assert.isFalse(await files.isCopiedToAsync(copy));

    await rm(path.join(copy, "other.js"));
    await mkdir(path.join(copy, "index.js"));
    Assert.isFalse(await files.isCopiedToAsync(copy));
  }

  @TestMethod
  public async takesTheRunRightsOfAPackagedAppsFileFromItsUnpackedCopy(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-lf-");
    using _archive = new ArchivedCopyFixture();
    const root = path.join(folder.path, "app.asar", "fake-pty");
    const unpacked = path.join(folder.path, "app.asar.unpacked", "fake-pty");
    await mkdir(root, { recursive: true });
    await mkdir(unpacked, { recursive: true });
    await writeFile(path.join(root, "index.js"), "exports.spawn = () => undefined;\n");
    for (const part of [root, unpacked])
      await writeFile(path.join(part, "helper"), "helper");
    await chmod(path.join(root, "helper"), 0o644);
    await chmod(path.join(unpacked, "helper"), 0o755);
    const copy = path.join(folder.path, "copy");
    const files = await LibraryFiles.readAsync(root, "file:///pty/index.js");

    await files.copyAsync(copy);

    Assert.areEqual((await stat(path.join(unpacked, "helper"))).mode, (await stat(path.join(copy, "helper"))).mode);
    Assert.isTrue(await files.isCopiedToAsync(copy));
  }
}
