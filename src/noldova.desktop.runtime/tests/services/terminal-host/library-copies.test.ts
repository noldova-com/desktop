/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { chmod, mkdir, readdir, readFile, stat, symlink, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { PassThrough } from "node:stream";
import { pathToFileURL } from "node:url";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { PseudoTerminalLibraryException } from "../../../src/exceptions/pseudo-terminal-library.exception.js";
import { LibraryCopies } from "../../../src/services/terminal-host/library-copies.js";
import { HeldRemovalFixture } from "../../fixtures/held-removal.fixture.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";
import { SocketFolderFixture } from "../../fixtures/socket-folder.fixture.js";

@TestClass
export class LibraryCopiesTests {
  private static readonly COMMON_JS: string = "exports.spawn = function () { return \"spawned\"; };\n";

  @TestMethod
  public async loadsTheModulesLibraryFromOneSharedCopyAndRemovesItOnceUnused(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-lc-");
    const entry = await LibraryCopiesTests.writePackageAsync(folder.path, "source", LibraryCopiesTests.COMMON_JS);
    const copies = new LibraryCopies(path.join(folder.path, "copies"), new PassThrough());

    const first = await copies.acquireAsync("notes", entry);
    const second = await copies.acquireAsync("notes", entry);
    const reused = await new LibraryCopies(path.join(folder.path, "copies"), new PassThrough()).acquireAsync("notes", entry);
    await copies.releaseAsync(first.folder);
    const keptWhileUsed = existsSync(first.folder);
    await copies.releaseAsync(second.folder);

    Assert.areEqual(first.folder, second.folder);
    Assert.areEqual(first.folder, reused.folder);
    Assert.areEqual(path.join(folder.path, "copies", "notes"), path.dirname(first.folder));
    Assert.areEqual(16, path.basename(first.folder).length);
    Assert.areEqual(first.library, second.library);
    Assert.areEqual("spawned", String(Reflect.apply(first.library.spawn, first.library, [])));
    Assert.isTrue(keptWhileUsed);
    Assert.isFalse(existsSync(first.folder));
    Assert.areEqual(0, copies.count);
  }

  @TestMethod
  public async keepsAnUpdatedLibraryInANewCopyAndRemovesTheOldOneWithoutPilingUp(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-lc-");
    const entry = await LibraryCopiesTests.writePackageAsync(folder.path, "source", LibraryCopiesTests.COMMON_JS);
    const copiesFolder = path.join(folder.path, "copies");
    const copies = new LibraryCopies(copiesFolder, new PassThrough());
    const older = await copies.acquireAsync("notes", entry);

    await LibraryCopiesTests.writePackageAsync(folder.path, "source", "exports.spawn = function () { return \"updated\"; };\n");
    const newer = await copies.acquireAsync("notes", entry);
    await copies.releaseAsync(older.folder);
    const afterUpdate = await readdir(path.join(copiesFolder, "notes"));
    await copies.clearAsync();

    Assert.areNotEqual(older.folder, newer.folder);
    Assert.areEqual(JSON.stringify([path.basename(newer.folder)]), JSON.stringify(afterUpdate));
    Assert.areEqual("updated", String(Reflect.apply(newer.library.spawn, newer.library, [])));
    Assert.isFalse(existsSync(copiesFolder));
  }

  @TestMethod
  public async loadsALibraryThatExportsItAsItsDefault(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-lc-");
    const entry = await LibraryCopiesTests.writePackageAsync(folder.path, "source", "export default { spawn() { return \"default\"; } };\n", "module");
    const copies = new LibraryCopies(path.join(folder.path, "copies"), new PassThrough());

    const copy = await copies.acquireAsync("notes", entry);

    Assert.areEqual("default", String(Reflect.apply(copy.library.spawn, copy.library, [])));
  }

  @TestMethod
  public async refusesALibraryThatHoldsALinkToAFolderOrAMissingOneAndCopiesNothing(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-lc-");
    const entry = await LibraryCopiesTests.writePackageAsync(folder.path, "source", LibraryCopiesTests.COMMON_JS);
    const root = path.join(folder.path, "source", "node_modules", "fake-pty");
    const copies = new LibraryCopies(path.join(folder.path, "copies"), new PassThrough());

    const toFolder = await LibraryCopiesTests.refuseThroughLinkAsync(copies, entry, path.join(root, "lib", "linked"), path.join(root, "lib"));
    const toNothing = await LibraryCopiesTests.refuseThroughLinkAsync(copies, entry, path.join(root, "lib", "gone"), path.join(root, "missing"));

    Assert.areEqual(LibraryCopiesTests.formatRefusal(path.join(root, "lib", "linked")), toFolder);
    Assert.areEqual(LibraryCopiesTests.formatRefusal(path.join(root, "lib", "gone")), toNothing);
    Assert.isFalse(existsSync(path.join(folder.path, "copies")));
    Assert.areEqual(0, copies.count);
  }

  @TestMethod
  public async leavesOutNodeGypsBinsFolderWithItsLinkFromTheCopyAndTheHash(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-lc-");
    const entry = await LibraryCopiesTests.writePackageAsync(folder.path, "source", LibraryCopiesTests.COMMON_JS);
    const root = path.join(folder.path, "source", "node_modules", "fake-pty");
    const copies = new LibraryCopies(path.join(folder.path, "copies"), new PassThrough());
    const plain = await copies.acquireAsync("notes", entry);
    await copies.releaseAsync(plain.folder);
    await mkdir(path.join(root, "build", "node_gyp_bins"), { recursive: true });
    await writeFile(path.join(root, "build", "node_gyp_bins", "notes.txt"), "node-gyp's own");
    await symlink(path.join(root, "lib"), path.join(root, "build", "node_gyp_bins", "python3"), "junction");

    const copy = await copies.acquireAsync("notes", entry);
    const files = (await readdir(copy.folder, { recursive: true })).map(t => t.replaceAll(path.sep, "/")).sort();
    await copies.releaseAsync(copy.folder);
    await mkdir(path.join(root, "lib", "build"), { recursive: true });
    const elsewhere = await LibraryCopiesTests.refuseThroughLinkAsync(copies, entry, path.join(root, "lib", "build", "node_gyp_bins"), path.join(root, "lib"));

    Assert.areEqual(plain.folder, copy.folder);
    Assert.areEqual("build,lib,lib/index.js,package.json", files.join(","));
    Assert.areEqual(LibraryCopiesTests.formatRefusal(path.join(root, "lib", "build", "node_gyp_bins")), elsewhere);
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  public async refusesALibraryThatHoldsALinkToAFile(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-lc-");
    const entry = await LibraryCopiesTests.writePackageAsync(folder.path, "source", LibraryCopiesTests.COMMON_JS);
    const link = path.join(folder.path, "source", "node_modules", "fake-pty", "alias.js");
    await symlink(path.join("lib", "index.js"), link);
    const copies = new LibraryCopies(path.join(folder.path, "copies"), new PassThrough());

    const refused = await Assert.throwsAsync(() => copies.acquireAsync("notes", entry), PseudoTerminalLibraryException);

    Assert.areEqual(LibraryCopiesTests.formatRefusal(link), refused.cause instanceof Error ? refused.cause.message : String.empty);
  }

  @TestMethod
  public async copiesEveryFileAndFolderOfTheLibraryWithItsMode(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-lc-");
    const entry = await LibraryCopiesTests.writePackageAsync(folder.path, "source", LibraryCopiesTests.COMMON_JS);
    const root = path.join(folder.path, "source", "node_modules", "fake-pty");
    await mkdir(path.join(root, "build", "empty"), { recursive: true });
    await mkdir(path.join(root, "prebuilds", "here"), { recursive: true });
    await writeFile(path.join(root, "prebuilds", "here", "spawn-helper"), "helper");
    await chmod(path.join(root, "prebuilds", "here", "spawn-helper"), 0o755);
    const copies = new LibraryCopies(path.join(folder.path, "copies"), new PassThrough());

    const copy = await copies.acquireAsync("notes", entry);
    const files = (await readdir(copy.folder, { recursive: true })).map(t => t.replaceAll(path.sep, "/")).sort();
    const helper = path.join(copy.folder, "prebuilds", "here", "spawn-helper");
    const text = await readFile(helper, "utf8");
    const mode = (await stat(helper)).mode;
    await copies.releaseAsync(copy.folder);

    Assert.areEqual("build,build/empty,lib,lib/index.js,package.json,prebuilds,prebuilds/here,prebuilds/here/spawn-helper", files.join(","));
    Assert.areEqual("helper", text);
    Assert.areEqual((await stat(path.join(root, "prebuilds", "here", "spawn-helper"))).mode, mode);
  }

  @TestMethod
  public async refusesWhatIsNotALibraryAndReleasesItsCopy(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-lc-");
    const empty = await LibraryCopiesTests.writePackageAsync(folder.path, "empty", "exports.other = 1;\n");
    const broken = await LibraryCopiesTests.writePackageAsync(folder.path, "broken", "throw new Error(\"The library broke.\");\n");
    await mkdir(path.join(folder.path, "loose"));
    await writeFile(path.join(folder.path, "loose", "index.js"), LibraryCopiesTests.COMMON_JS);
    const loose = pathToFileURL(path.join(folder.path, "loose", "index.js")).href;
    const copies = new LibraryCopies(path.join(folder.path, "copies"), new PassThrough());

    const noSpawn = await Assert.throwsAsync(() => copies.acquireAsync("notes", empty), PseudoTerminalLibraryException);
    const failed = await Assert.throwsAsync(() => copies.acquireAsync("notes", broken), PseudoTerminalLibraryException);
    const outside = await Assert.throwsAsync(() => copies.acquireAsync("notes", loose), PseudoTerminalLibraryException);
    const remote = await Assert.throwsAsync(() => copies.acquireAsync("notes", "https://example.com/pty.js"), PseudoTerminalLibraryException);

    Assert.areEqual(`The pseudo-terminal library at ${empty} could not be loaded.`, noSpawn.message);
    Assert.areEqual(empty, noSpawn.libraryUrl);
    Assert.isTrue(failed.cause instanceof Error);
    Assert.areEqual(loose, outside.libraryUrl);
    Assert.isTrue(remote.cause instanceof TypeError);
    Assert.areEqual(0, copies.count);
    Assert.areEqual(0, (await readdir(path.join(folder.path, "copies", "notes"))).length);
  }

  @TestMethod
  public async leavesAFolderItDidNotHandOut(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-lc-");
    const other = path.join(folder.path, "copies", "notes", "other");
    await mkdir(other, { recursive: true });
    const copies = new LibraryCopies(path.join(folder.path, "copies"), new PassThrough());

    await copies.releaseAsync(other);

    Assert.isTrue(existsSync(other));
    Assert.areEqual(0, copies.count);
  }

  @TestMethod
  public async handsOutAWholeCopyToAnAcquireThatComesWhileTheLastUserReleasesIt(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-lc-");
    const entry = await LibraryCopiesTests.writePackageAsync(folder.path, "source", LibraryCopiesTests.COMMON_JS);
    const copies = new LibraryCopies(path.join(folder.path, "copies"), new PassThrough());
    const first = await copies.acquireAsync("notes", entry);

    using removal = new HeldRemovalFixture();
    const releasing = copies.releaseAsync(first.folder);
    const acquiring = copies.acquireAsync("notes", entry);
    await removal.reached;
    removal.open();
    await releasing;
    const second = await acquiring;
    const whole = existsSync(path.join(second.folder, "lib", "index.js"));
    await copies.releaseAsync(second.folder);

    Assert.areEqual(first.folder, second.folder);
    Assert.isTrue(whole);
    Assert.areEqual(String.empty, (await readdir(path.dirname(first.folder))).filter(t => t !== path.basename(first.folder)).join(","));
    Assert.areEqual(0, copies.count);
  }

  @TestMethod
  public async releasesACopySomethingElseRemovedWithoutAReport(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-lc-");
    const entry = await LibraryCopiesTests.writePackageAsync(folder.path, "source", LibraryCopiesTests.COMMON_JS);
    const diagnostics = new PassThrough({ encoding: "utf8" });
    const copies = new LibraryCopies(path.join(folder.path, "copies"), diagnostics);
    const copy = await copies.acquireAsync("notes", entry);

    await copies.clearAsync();
    await copies.releaseAsync(copy.folder);

    Assert.isNull(diagnostics.read());
    Assert.areEqual(0, copies.count);
  }

  @TestMethod
  public async reportsACopyItCannotRemoveAndForgetsIt(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-lc-");
    const entry = await LibraryCopiesTests.writePackageAsync(folder.path, "source", LibraryCopiesTests.COMMON_JS);
    const diagnostics = new PassThrough({ encoding: "utf8" });
    const copies = new LibraryCopies(path.join(folder.path, "copies"), diagnostics);
    const copy = await copies.acquireAsync("notes", entry);

    const holder = await LibraryCopiesTests.holdAsync(copy.folder);
    try {
      await copies.releaseAsync(copy.folder);
    }
    finally {
      await holder[Symbol.asyncDispose]();
    }

    const report = String(diagnostics.read());
    Assert.isTrue(report.startsWith(`The pseudo-terminal library copy ${copy.folder} could not be removed: `), report);
    Assert.areEqual(0, copies.count);
  }

  private static async holdAsync(folder: string): Promise<AsyncDisposable> {
    if (process.platform !== "win32") {
      await chmod(path.dirname(folder), 0o500);
      return { [Symbol.asyncDispose]: () => chmod(path.dirname(folder), 0o700) };
    }
    const child = spawn(process.execPath, ["-e", "process.stdout.write(\"held\"); setInterval(() => undefined, 1000)"], { cwd: folder, stdio: ["ignore", "pipe", "ignore"] });
    await once(child.stdout, "data");
    return {
      [Symbol.asyncDispose]: async () => {
        const exited = once(child, "exit");
        child.kill();
        await exited;
      }
    };
  }

  private static async refuseThroughLinkAsync(copies: LibraryCopies, entry: string, link: string, target: string): Promise<string> {
    await symlink(target, link, "junction");
    const refused = await Assert.throwsAsync(() => copies.acquireAsync("notes", entry), PseudoTerminalLibraryException);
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
