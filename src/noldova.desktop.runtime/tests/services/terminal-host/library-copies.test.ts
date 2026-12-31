/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { chmod, lstat, mkdir, readdir, readFile, readlink, rename, rm, stat, symlink, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { mock } from "node:test";
import { pathToFileURL } from "node:url";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { DataDirectoryOwnedException } from "../../../src/exceptions/data-directory-owned.exception.js";
import { PseudoTerminalLibraryException } from "../../../src/exceptions/pseudo-terminal-library.exception.js";
import { DataDirectory } from "../../../src/services/data-directory/data-directory.js";
import { OwnershipLock } from "../../../src/services/ownership/ownership-lock.js";
import { LibraryCopies } from "../../../src/services/terminal-host/library-copies.js";
import { AlteredCopyFixture } from "../../fixtures/altered-copy.fixture.js";
import { AppearingFolderFixture } from "../../fixtures/appearing-folder.fixture.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";
import { RefusedFolderFixture } from "../../fixtures/refused-folder.fixture.js";
import { SocketFolderFixture } from "../../fixtures/socket-folder.fixture.js";

@TestClass
export class LibraryCopiesTests {
  private static readonly COMMON_JS: string = "exports.spawn = function () { return \"spawned\"; };\n";
  private static readonly DAMAGES: Readonly<Record<string, (copy: string, aside: string) => Promise<unknown>>> = {
    addedFile: t => writeFile(path.join(t, "lib", "mine.js"), "mine"),
    addedFolder: t => mkdir(path.join(t, "mine")),
    missingFile: t => rm(path.join(t, "lib", "index.js")),
    changedFile: t => writeFile(path.join(t, "lib", "index.js"), LibraryCopiesTests.COMMON_JS.replace("spawned", "altered")),
    lostRunRight: t => chmod(path.join(t, "helper"), 0o644),
    linkedFile: async (t, aside) => {
      await rename(path.join(t, "package.json"), aside);
      await symlink(aside, path.join(t, "package.json"));
    },
    movedPart: async (t, aside) => {
      await rename(path.join(t, "lib"), aside);
      await symlink(aside, path.join(t, "lib"), "junction");
    },
    movedCopy: async (t, aside) => {
      await rename(t, aside);
      await symlink(aside, t, "junction");
    },
    nodeGypBins: t => mkdir(path.join(t, "build", "node_gyp_bins"), { recursive: true }),
    emptyFolder: async (t, aside) => {
      await rename(t, aside);
      await mkdir(t);
    },
    otherFile: async (t, aside) => {
      await rename(t, aside);
      await writeFile(t, "mine");
    }
  };

  @TestMethod
  public async loadsTheModulesLibraryFromOneCopyThatEveryLaterHostUsesAgain(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-lc-");
    const entry = await LibraryCopiesTests.writePackageAsync(folder.path, "source", LibraryCopiesTests.COMMON_JS);
    const copies = new LibraryCopies(path.join(folder.path, "copies"), process.platform);

    const [first, second] = await Promise.all([copies.loadAsync("notes", entry), copies.loadAsync("notes", entry)]);
    const made = await LibraryCopiesTests.describeAsync(path.join(folder.path, "copies"));
    await new LibraryCopies(path.join(folder.path, "copies"), process.platform).loadAsync("notes", entry);

    Assert.areEqual(first, second);
    Assert.areEqual("spawned", String(Reflect.apply(first.spawn, first, [])));
    const found = await LibraryCopiesTests.listCopiesAsync(folder.path);
    Assert.areEqual(1, found.length);
    Assert.areEqual(16, path.basename(String(found[0])).length);
    Assert.areEqual(made, await LibraryCopiesTests.describeAsync(path.join(folder.path, "copies")));
  }

  @TestMethod
  public async copiesAnUpdatedLibraryAnewAndLeavesTheOlderCopy(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-lc-");
    const entry = await LibraryCopiesTests.writePackageAsync(folder.path, "source", LibraryCopiesTests.COMMON_JS);
    const copies = new LibraryCopies(path.join(folder.path, "copies"), process.platform);
    await copies.loadAsync("notes", entry);
    const [older] = await LibraryCopiesTests.listCopiesAsync(folder.path);
    const before = await LibraryCopiesTests.describeAsync(String(older));

    await LibraryCopiesTests.writePackageAsync(folder.path, "source", "exports.spawn = function () { return \"updated\"; };\n");
    const newer = await copies.loadAsync("notes", entry);

    Assert.areEqual("updated", String(Reflect.apply(newer.spawn, newer, [])));
    Assert.areEqual(2, (await LibraryCopiesTests.listCopiesAsync(folder.path)).length);
    Assert.areEqual(before, await LibraryCopiesTests.describeAsync(String(older)));
  }

  @TestMethod
  @TestData("addedFile")
  @TestData("addedFolder")
  @TestData("missingFile")
  @TestData("changedFile")
  @TestData("movedPart")
  @TestData("movedCopy")
  @TestData("nodeGypBins")
  @TestData("emptyFolder")
  @TestData("otherFile")
  public async leavesACopyThatDiffersAsItIsAndMakesOneNewOneOverThreeStarts(damage: string): Promise<void> {
    await LibraryCopiesTests.expectOneReplacementAsync(damage);
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  @TestData("lostRunRight")
  @TestData("linkedFile")
  public async leavesACopyWithAnotherRightOrALinkedFileAsItIsAndMakesOneNewOne(damage: string): Promise<void> {
    await LibraryCopiesTests.expectOneReplacementAsync(damage);
  }

  @TestMethod
  public async neverUsesOrRemovesACopyThatAStoppedHostLeftHalf(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-lc-");
    const entry = await LibraryCopiesTests.writePackageAsync(folder.path, "source", LibraryCopiesTests.COMMON_JS);
    const name = await LibraryCopiesTests.readNameAsync(folder.path, entry);
    const half = path.join(folder.path, "copies", "notes", `${name}.0e3c4d1a-6f0b-4c0e-9d1f-2b7a5c8e9f10.tmp`);
    await mkdir(path.join(half, "lib"), { recursive: true });
    await writeFile(path.join(half, "package.json"), "{");

    await new LibraryCopies(path.join(folder.path, "copies"), process.platform).loadAsync("notes", entry);

    Assert.areEqual("{", await readFile(path.join(half, "package.json"), "utf8"));
    Assert.areEqual(name, (await LibraryCopiesTests.listCopiesAsync(folder.path)).map(t => path.basename(t)).join(","));
  }

  @TestMethod
  public async givesTwoHostsThatCopyAtOnceOneWholeCopy(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-lc-");
    const entry = await LibraryCopiesTests.writePackageAsync(folder.path, "source", LibraryCopiesTests.COMMON_JS);
    const load = (): Promise<unknown> => new LibraryCopies(path.join(folder.path, "copies"), process.platform).loadAsync("notes", entry);

    const libraries = await Promise.all([load(), load(), load()]);

    Assert.areEqual(3, libraries.length);
    Assert.areEqual(1, (await LibraryCopiesTests.listCopiesAsync(folder.path)).length);
  }

  @TestMethod
  public async givesNoCopyItsNameWhileAnotherHostHoldsTheLockAndGoesOnOnceThatOneIsGone(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-lc-");
    const entry = await LibraryCopiesTests.writePackageAsync(folder.path, "source", LibraryCopiesTests.COMMON_JS);
    const name = await LibraryCopiesTests.readNameAsync(folder.path, entry);
    const copies = new LibraryCopies(path.join(folder.path, "copies"), process.platform, 0);
    const lock = OwnershipLock.acquire(new DataDirectory(path.join(folder.path, "copies", "notes", `${name}.lock`)));
    try {
      await Assert.throwsAsync(() => copies.loadAsync("notes", entry), DataDirectoryOwnedException);
      Assert.areEqual(0, (await LibraryCopiesTests.listCopiesAsync(folder.path)).length);
    }
    finally {
      lock.release();
    }

    await copies.loadAsync("notes", entry);

    Assert.areEqual(1, (await LibraryCopiesTests.listCopiesAsync(folder.path)).length);
  }

  @TestMethod
  public async waitsOnWhenAnotherHostTakesTheLockRightAfterItWasSeenFree(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-lc-");
    const entry = await LibraryCopiesTests.writePackageAsync(folder.path, "source", LibraryCopiesTests.COMMON_JS);
    const name = await LibraryCopiesTests.readNameAsync(folder.path, entry);
    const lock = OwnershipLock.acquire(new DataDirectory(path.join(folder.path, "copies", "notes", `${name}.lock`)));
    let looks = 0;
    const looking = mock.method(OwnershipLock, "isOwned", () => {
      looks++;
      if (looks === 2)
        lock.release();
      return false;
    });
    try {
      await new LibraryCopies(path.join(folder.path, "copies"), process.platform).loadAsync("notes", entry);
    }
    finally {
      looking.mock.restore();
      lock.release();
    }

    Assert.areEqual(2, looks);
    Assert.areEqual(1, (await LibraryCopiesTests.listCopiesAsync(folder.path)).length);
  }

  @TestMethod
  public async givesNoNameToACopyThatIsNotTheSameAsTheLibrary(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-lc-");
    const entry = await LibraryCopiesTests.writePackageAsync(folder.path, "source", LibraryCopiesTests.COMMON_JS);
    const copies = new LibraryCopies(path.join(folder.path, "copies"), process.platform);
    let refused: PseudoTerminalLibraryException;
    {
      using _altered = new AlteredCopyFixture();
      refused = await Assert.throwsAsync(() => copies.loadAsync("notes", entry), PseudoTerminalLibraryException);
    }

    Assert.isTrue(String(refused.cause).endsWith(" is not the same as the library."), String(refused.cause));
    Assert.areEqual(0, (await LibraryCopiesTests.listCopiesAsync(folder.path)).length);
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async leavesAnEmptyFolderThatAppearsRightBeforeTheCopyGetsItsName(isWindows: boolean): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-lc-");
    const entry = await LibraryCopiesTests.writePackageAsync(folder.path, "source", LibraryCopiesTests.COMMON_JS);
    const name = await LibraryCopiesTests.readNameAsync(folder.path, entry);
    using appearing = new AppearingFolderFixture(name);

    await new LibraryCopies(path.join(folder.path, "copies"), isWindows ? "win32" : process.platform).loadAsync("notes", entry);

    Assert.isTrue(appearing.hasAppeared);
    Assert.areEqual(0, (await readdir(path.join(folder.path, "copies", "notes", name))).length);
    Assert.areEqual(`${name},${name}-2`, (await LibraryCopiesTests.listCopiesAsync(folder.path)).map(t => path.basename(t)).join(","));
  }

  @TestMethod
  public async saysWhyACopyCouldNotGetItsNameAndMakesItWhenAskedAgain(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-lc-");
    const entry = await LibraryCopiesTests.writePackageAsync(folder.path, "source", LibraryCopiesTests.COMMON_JS);
    const name = await LibraryCopiesTests.readNameAsync(folder.path, entry);
    const copies = new LibraryCopies(path.join(folder.path, "copies"), process.platform);
    let refused: Error;
    {
      using _refusal = new RefusedFolderFixture(name);
      refused = await Assert.throwsAsync(() => copies.loadAsync("notes", entry), Error);
    }
    const unnamed = (await LibraryCopiesTests.listCopiesAsync(folder.path)).length;

    await copies.loadAsync("notes", entry);

    Assert.areEqual("The folder can't be made.", refused.message);
    Assert.areEqual(0, unnamed);
    Assert.areEqual(name, (await LibraryCopiesTests.listCopiesAsync(folder.path)).map(t => path.basename(t)).join(","));
  }

  @TestMethod
  @TestData("copies")
  @TestData("copies/notes")
  public async refusesToCopyThroughALinkInThePlaceOfItsFolder(name: string): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-lc-");
    const entry = await LibraryCopiesTests.writePackageAsync(folder.path, "source", LibraryCopiesTests.COMMON_JS);
    const other = path.join(folder.path, "other");
    await mkdir(other);
    const link = path.join(folder.path, ...name.split("/"));
    await mkdir(path.dirname(link), { recursive: true });
    await symlink(other, link, "junction");

    const refused = await Assert.throwsAsync(() => new LibraryCopies(path.join(folder.path, "copies"), process.platform).loadAsync("notes", entry), PseudoTerminalLibraryException);

    Assert.areEqual(`The pseudo-terminal library copies need the folder ${link}, which is something else.`, refused.cause instanceof Error ? refused.cause.message : String.empty);
    Assert.areEqual(0, (await readdir(other)).length);
  }

  @TestMethod
  public async loadsALibraryThatExportsItAsItsDefault(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-lc-");
    const entry = await LibraryCopiesTests.writePackageAsync(folder.path, "source", "export default { spawn() { return \"default\"; } };\n", "module");
    const copies = new LibraryCopies(path.join(folder.path, "copies"), process.platform);

    const library = await copies.loadAsync("notes", entry);

    Assert.areEqual("default", String(Reflect.apply(library.spawn, library, [])));
  }

  @TestMethod
  public async refusesALibraryThatHoldsALinkToAFolderOrAMissingOneAndCopiesNothing(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-lc-");
    const entry = await LibraryCopiesTests.writePackageAsync(folder.path, "source", LibraryCopiesTests.COMMON_JS);
    const root = path.join(folder.path, "source", "node_modules", "fake-pty");
    const copies = new LibraryCopies(path.join(folder.path, "copies"), process.platform);

    const toFolder = await LibraryCopiesTests.refuseThroughLinkAsync(copies, entry, path.join(root, "lib", "linked"), path.join(root, "lib"));
    const toNothing = await LibraryCopiesTests.refuseThroughLinkAsync(copies, entry, path.join(root, "lib", "gone"), path.join(root, "missing"));

    Assert.areEqual(LibraryCopiesTests.formatRefusal(path.join(root, "lib", "linked")), toFolder);
    Assert.areEqual(LibraryCopiesTests.formatRefusal(path.join(root, "lib", "gone")), toNothing);
    Assert.isFalse(existsSync(path.join(folder.path, "copies")));
  }

  @TestMethod
  public async leavesOutNodeGypsBinsFolderWithItsLinkFromTheCopyAndTheHash(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-lc-");
    const entry = await LibraryCopiesTests.writePackageAsync(folder.path, "source", LibraryCopiesTests.COMMON_JS);
    const root = path.join(folder.path, "source", "node_modules", "fake-pty");
    const copies = new LibraryCopies(path.join(folder.path, "copies"), process.platform);
    await copies.loadAsync("notes", entry);
    const plain = await LibraryCopiesTests.listCopiesAsync(folder.path);
    await mkdir(path.join(root, "build", "node_gyp_bins"), { recursive: true });
    await writeFile(path.join(root, "build", "node_gyp_bins", "notes.txt"), "node-gyp's own");
    await symlink(path.join(root, "lib"), path.join(root, "build", "node_gyp_bins", "python3"), "junction");

    await new LibraryCopies(path.join(folder.path, "copies"), process.platform).loadAsync("notes", entry);
    const [copy] = await LibraryCopiesTests.listCopiesAsync(folder.path);
    const files = (await readdir(String(copy), { recursive: true })).map(t => t.replaceAll(path.sep, "/")).sort();
    await mkdir(path.join(root, "lib", "build"), { recursive: true });
    const elsewhere = await LibraryCopiesTests.refuseThroughLinkAsync(copies, entry, path.join(root, "lib", "build", "node_gyp_bins"), path.join(root, "lib"));

    Assert.areEqual(plain.join(","), (await LibraryCopiesTests.listCopiesAsync(folder.path)).join(","));
    Assert.areEqual("lib,lib/index.js,package.json", files.join(","));
    Assert.areEqual(LibraryCopiesTests.formatRefusal(path.join(root, "lib", "build", "node_gyp_bins")), elsewhere);
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  public async refusesALibraryThatHoldsALinkToAFile(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-lc-");
    const entry = await LibraryCopiesTests.writePackageAsync(folder.path, "source", LibraryCopiesTests.COMMON_JS);
    const link = path.join(folder.path, "source", "node_modules", "fake-pty", "alias.js");
    await symlink(path.join("lib", "index.js"), link);
    const copies = new LibraryCopies(path.join(folder.path, "copies"), process.platform);

    const refused = await Assert.throwsAsync(() => copies.loadAsync("notes", entry), PseudoTerminalLibraryException);

    Assert.areEqual(LibraryCopiesTests.formatRefusal(link), refused.cause instanceof Error ? refused.cause.message : String.empty);
  }

  @TestMethod
  public async copiesEveryFileOfTheLibraryWithItsFolderAndMode(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-lc-");
    const entry = await LibraryCopiesTests.writePackageAsync(folder.path, "source", LibraryCopiesTests.COMMON_JS);
    const root = path.join(folder.path, "source", "node_modules", "fake-pty");
    await mkdir(path.join(root, "build", "empty"), { recursive: true });
    await mkdir(path.join(root, "prebuilds", "here"), { recursive: true });
    await writeFile(path.join(root, "prebuilds", "here", "spawn-helper"), "helper");
    await chmod(path.join(root, "prebuilds", "here", "spawn-helper"), 0o755);

    await new LibraryCopies(path.join(folder.path, "copies"), process.platform).loadAsync("notes", entry);
    const [copy] = await LibraryCopiesTests.listCopiesAsync(folder.path);
    const files = (await readdir(String(copy), { recursive: true })).map(t => t.replaceAll(path.sep, "/")).sort();
    const helper = path.join(String(copy), "prebuilds", "here", "spawn-helper");
    const text = await readFile(helper, "utf8");
    const mode = (await stat(helper)).mode;

    Assert.areEqual("lib,lib/index.js,package.json,prebuilds,prebuilds/here,prebuilds/here/spawn-helper", files.join(","));
    Assert.areEqual("helper", text);
    Assert.areEqual((await stat(path.join(root, "prebuilds", "here", "spawn-helper"))).mode, mode);
  }

  @TestMethod
  public async refusesWhatIsNotALibrary(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-lc-");
    const empty = await LibraryCopiesTests.writePackageAsync(folder.path, "empty", "exports.other = 1;\n");
    const broken = await LibraryCopiesTests.writePackageAsync(folder.path, "broken", "throw new Error(\"The library broke.\");\n");
    await mkdir(path.join(folder.path, "loose"));
    await writeFile(path.join(folder.path, "loose", "index.js"), LibraryCopiesTests.COMMON_JS);
    const loose = pathToFileURL(path.join(folder.path, "loose", "index.js")).href;
    const copies = new LibraryCopies(path.join(folder.path, "copies"), process.platform);

    const noSpawn = await Assert.throwsAsync(() => copies.loadAsync("notes", empty), PseudoTerminalLibraryException);
    const failed = await Assert.throwsAsync(() => copies.loadAsync("notes", broken), PseudoTerminalLibraryException);
    const outside = await Assert.throwsAsync(() => copies.loadAsync("notes", loose), PseudoTerminalLibraryException);
    const remote = await Assert.throwsAsync(() => copies.loadAsync("notes", "https://example.com/pty.js"), PseudoTerminalLibraryException);

    Assert.areEqual(`The pseudo-terminal library at ${empty} could not be loaded.`, noSpawn.message);
    Assert.areEqual(empty, noSpawn.libraryUrl);
    Assert.isTrue(failed.cause instanceof Error);
    Assert.areEqual(loose, outside.libraryUrl);
    Assert.isTrue(remote.cause instanceof TypeError);
  }

  private static async listCopiesAsync(root: string): Promise<readonly string[]> {
    const folder = path.join(root, "copies", "notes");
    return (await readdir(folder)).filter(t => /^[0-9a-f]{16}(-\d+)?$/u.test(t)).sort().map(t => path.join(folder, t));
  }

  private static async readNameAsync(root: string, entry: string): Promise<string> {
    await new LibraryCopies(path.join(root, "elsewhere"), process.platform).loadAsync("notes", entry);
    return (await readdir(path.join(root, "elsewhere", "notes"))).find(t => /^[0-9a-f]{16}$/u.test(t)) ?? String.empty;
  }

  private static async describeAsync(target: string): Promise<string> {
    const stats = await lstat(target);
    if (stats.isSymbolicLink())
      return `link ${await readlink(target)}`;
    if (!stats.isDirectory())
      return `file ${stats.mode} ${await readFile(target, "base64")}`;
    const items: string[] = [];
    for (const name of (await readdir(target)).sort())
      items.push(`${name}: ${await LibraryCopiesTests.describeAsync(path.join(target, name))}`);
    return `folder {${items.join("; ")}}`;
  }

  private static async expectOneReplacementAsync(damage: string): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-lc-");
    const entry = await LibraryCopiesTests.writePackageAsync(folder.path, "source", LibraryCopiesTests.COMMON_JS);
    const helper = path.join(folder.path, "source", "node_modules", "fake-pty", "helper");
    await writeFile(helper, "helper");
    await chmod(helper, 0o755);
    const startAsync = async (): Promise<string> => {
      const library = await new LibraryCopies(path.join(folder.path, "copies"), process.platform).loadAsync("notes", entry);
      return String(Reflect.apply(library.spawn, library, []));
    };
    await startAsync();
    const [copy] = await LibraryCopiesTests.listCopiesAsync(folder.path);
    const aside = path.join(folder.path, "aside");
    await LibraryCopiesTests.DAMAGES[damage]?.(String(copy), aside);
    const damaged = await LibraryCopiesTests.describeAsync(String(copy));
    const kept = await LibraryCopiesTests.describeAsync(folder.path);

    const answers = [await startAsync(), await startAsync(), await startAsync()];

    Assert.areNotEqual(kept, await LibraryCopiesTests.describeAsync(folder.path));
    Assert.areEqual("spawned,spawned,spawned", answers.join(","));
    Assert.areEqual(damaged, await LibraryCopiesTests.describeAsync(String(copy)));
    Assert.areEqual(`${copy},${copy}-2`, (await LibraryCopiesTests.listCopiesAsync(folder.path)).join(","));
  }

  private static async refuseThroughLinkAsync(copies: LibraryCopies, entry: string, link: string, target: string): Promise<string> {
    await symlink(target, link, "junction");
    const refused = await Assert.throwsAsync(() => copies.loadAsync("notes", entry), PseudoTerminalLibraryException);
    await unlink(link);
    return refused.cause instanceof Error ? refused.cause.message : String.empty;
  }

  private static formatRefusal(link: string): string {
    return `The library holds a symbolic link, ${link}, which the terminal host does not copy; a lasting pseudo-terminal needs a library of plain files and folders.`;
  }

  private static async writePackageAsync(root: string, name: string, source: string, type: string = "commonjs"): Promise<string> {
    const folder = path.join(root, name, "node_modules", "fake-pty");
    await mkdir(path.join(folder, "lib"), { recursive: true });
    await writeFile(path.join(folder, "package.json"), JSON.stringify({ name: "fake-pty", version: "1.0.0", main: "lib/index.js", type }));
    await writeFile(path.join(folder, "lib", "index.js"), source);
    return pathToFileURL(path.join(folder, "lib", "index.js")).href;
  }
}
