/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, readFile, stat, symlink, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { BuildException } from "../../../src/exceptions/build.exception.js";
import { EngineArchive } from "../../../src/services/desktop/engine-archive.js";
import { SourceTreeFixture } from "../../fixtures/source-tree.fixture.js";
import { type IZipEntry, ZipArchiveFixture } from "../../fixtures/zip-archive.fixture.js";

@TestClass
export class EngineArchiveTests {
  @TestMethod
  public async unpacksFilesAndKeepsWhatMayRunAsync(): Promise<void> {
    await using tree = await SourceTreeFixture.createAsync();
    const folder = await EngineArchiveTests.unpackAsync(tree.path, [{ name: "bin/electron", content: "program", mode: 0o100755 }, { name: "version", content: "1.2.3" }]);

    Assert.areEqual("program", await readFile(path.join(folder, "bin", "electron"), "utf8"));
    if (process.platform !== "win32")
      Assert.areEqual(0o755, (await stat(path.join(folder, "bin", "electron"))).mode & 0o777);
  }

  @TestMethod
  public async refusesAnArchiveThatLeadsOutsideAndOneThatIsNoneAsync(): Promise<void> {
    await using tree = await SourceTreeFixture.createAsync();
    const cases: readonly (readonly IZipEntry[])[] = [
      [{ name: "../outside", content: "text" }],
      [{ name: "link", content: "../outside", mode: ZipArchiveFixture.LINK_MODE }, { name: "link/file", content: "text" }]
    ];
    for (const entries of cases)
      await Assert.throwsAsync(() => EngineArchiveTests.unpackAsync(tree.path, entries), BuildException);
    const archive = path.join(tree.path, "text.zip");
    await writeFile(archive, "no archive");

    const error = await Assert.throwsAsync(() => EngineArchive.unpackAsync(archive, path.join(tree.path, "none")), BuildException);

    Assert.isTrue(error.message.startsWith("The downloaded Electron couldn't be unpacked: "), error.message);
    await Assert.throwsAsync(() => readFile(path.join(tree.path, "outside")), Error);
  }

  @TestMethod
  public async refusesALinkThatLeadsOutsideOrNowhereAndTakesOneInsideAsync(): Promise<void> {
    await using tree = await SourceTreeFixture.createAsync({ "engine/inside/file": "text" });
    const folder = path.join(tree.path, "engine");
    const kind = process.platform === "win32" ? "junction" : "dir";
    await symlink(path.join(folder, "inside"), path.join(folder, "near"), kind);
    await EngineArchive.requireContainedAsync(folder);
    await mkdir(path.join(tree.path, "engine-beside"));
    await symlink(path.join(tree.path, "engine-beside"), path.join(folder, "away"), kind);

    const error = await Assert.throwsAsync(() => EngineArchive.requireContainedAsync(folder), BuildException);
    await using broken = await SourceTreeFixture.createAsync({ "engine/file": "text" });
    await symlink(path.join(broken.path, "engine", "missing"), path.join(broken.path, "engine", "lost"), kind);
    const lost = await Assert.throwsAsync(() => EngineArchive.requireContainedAsync(path.join(broken.path, "engine")), BuildException);

    Assert.areEqual("The downloaded Electron holds away, a link that leads to nothing inside it.", error.message);
    Assert.areEqual("The downloaded Electron holds lost, a link that leads to nothing inside it.", lost.message);
  }

  @TestMethod
  public async saysThatElectronsPackageBringsNoUnpackerAsync(): Promise<void> {
    for (const unpacker of [{}, null, { extract: "text" }]) {
      const error = await Assert.throwsAsync(() => EngineArchive.unpackAsync("archive", "folder", unpacker), BuildException);

      Assert.areEqual("Electron's package brings no program that unpacks an Electron, so the one named in desktop.electron cannot be installed.", error.message);
    }
  }

  private static async unpackAsync(root: string, entries: readonly IZipEntry[]): Promise<string> {
    const archive = path.join(root, "archive.zip");
    const folder = path.join(root, "unpacked");
    await writeFile(archive, ZipArchiveFixture.create(entries));
    await EngineArchive.unpackAsync(archive, folder);
    return folder;
  }
}
