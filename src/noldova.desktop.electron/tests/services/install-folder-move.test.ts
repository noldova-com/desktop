/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { InstallFolderMove, type IMainProcessFiles, type IProgramHost, type IShownPathStatus, StartedProgram } from "@noldova/desktop.electron";

import { ClosingMainProcessLog } from "../fixtures/closing-main-process-log.fixture.js";
import { Condition } from "../fixtures/condition.fixture.js";
import { FakeApplicationHost } from "../fixtures/fake-application-host.fixture.js";
import { FakeMainProcessLog } from "../fixtures/fake-main-process-log.fixture.js";
import { FakeShellHost } from "../fixtures/fake-shell-host.fixture.js";

class Bundle {
  public readonly identifier: string;
  public readonly version: string;

  public constructor(identifier: string, version: string) {
    this.identifier = identifier;
    this.version = version;
  }

  public static sample(version: string): Bundle {
    return new Bundle("com.example.sample", version);
  }
}

class BundleCase {
  public readonly name: string;
  public readonly failures: ReadonlyMap<string, Error>;
  public readonly bundle: Bundle;
  public readonly read: string;

  public constructor(name: string, failures: ReadonlyMap<string, Error>, bundle: Bundle, read: string = String.empty) {
    this.name = name;
    this.failures = failures;
    this.bundle = bundle;
    this.read = read;
  }
}

class VersionCase {
  public readonly old: string;
  public readonly version: string;

  public constructor(old: string, version: string) {
    this.old = old;
    this.version = version;
  }
}

class LinkCase {
  public readonly name: string;
  public readonly home: string;
  public readonly copy: string;
  public readonly linked: string | null;

  public constructor(name: string, home: string, copy: string, linked: string | null) {
    this.name = name;
    this.home = home;
    this.copy = copy;
    this.linked = linked;
  }
}

class MoveOptions {
  public platform: string = "darwin";
  public program: string = "/Applications/Sample.app/Contents/MacOS/Sample";
  public isPackaged: boolean = true;
  public installFolder: string | null = "Sample Makers";
  public existing: readonly string[] = [];
  public home: string | null = "/Users/sample";
  public failures: ReadonlyMap<string, Error> = new Map();
  public bundles: ReadonlyMap<string, Bundle> = new Map();
  public processes: ReadonlyMap<number, Error | null> = new Map();
  public log: FakeMainProcessLog = new FakeMainProcessLog();
}

class OtherCopyCase {
  public readonly name: string;
  public readonly options: Partial<MoveOptions>;

  public constructor(name: string, options: Partial<MoveOptions>) {
    this.name = name;
    this.options = options;
  }
}

class ScriptedPrograms implements IProgramHost {
  private readonly failures: ReadonlyMap<string, Error>;
  private readonly bundles: ReadonlyMap<string, Bundle>;

  public readonly runs: string[] = [];

  public constructor(failures: ReadonlyMap<string, Error>, bundles: ReadonlyMap<string, Bundle>) {
    this.failures = failures;
    this.bundles = bundles;
  }

  public runAsync(file: string, programArguments: readonly string[]): Promise<string> {
    const run = [file, ...programArguments].join(" ");
    this.runs.push(run);
    const failure = [...this.failures].find(([prefix]) => run.startsWith(prefix))?.[1];
    if (!Object.isUndefined(failure))
      return Promise.reject(failure);
    const bundle = [...this.bundles].find(([folder]) => run.endsWith(`${folder}/Contents/Info.plist`))?.[1];
    const read = Object.isUndefined(bundle) ? String.empty : run.includes(" CFBundleIdentifier ") ? bundle.identifier : bundle.version;
    return Promise.resolve(`${read}\n`);
  }

  public start(): StartedProgram {
    return new StartedProgram(() => undefined);
  }
}

class ExistingFiles implements IMainProcessFiles {
  private readonly existing: ReadonlySet<string>;

  public readonly renames: string[] = [];
  public readonly folders: Map<string, string[]> = new Map();
  public readonly links: Map<string, string> = new Map();
  public renameFailure: Error | null;
  public readdirFailure: Error | null;
  public realpathFailure: Error | null;

  public constructor(existing: readonly string[]) {
    this.existing = new Set(existing);
    this.renameFailure = null;
    this.readdirFailure = null;
    this.realpathFailure = null;
  }

  public static systemError(code: string, message: string): Error {
    return Object.assign(new Error(message), { code });
  }

  public readdir(folder: string): Promise<string[]> {
    const entries = this.folders.get(folder);
    if (!Object.isNull(this.readdirFailure))
      return Promise.reject(this.readdirFailure);
    return Object.isUndefined(entries) ? Promise.reject(ExistingFiles.systemError("ENOENT", `ENOENT: no such file or directory, scandir '${folder}'`)) : Promise.resolve(entries);
  }

  public rename(from: string, to: string): Promise<void> {
    this.renames.push(`${from} -> ${to}`);
    return Object.isNull(this.renameFailure) ? Promise.resolve() : Promise.reject(this.renameFailure);
  }

  public lstat(file: string): Promise<IShownPathStatus> {
    return this.existing.has(file) ? Promise.resolve({ mode: 0o40755, isFile: () => false, isDirectory: () => true, isSymbolicLink: () => false }) : Promise.reject(new Error(`ENOENT: ${file}`));
  }

  public readlink(link: string): Promise<string> {
    return Promise.reject(new Error(`EINVAL: ${link}`));
  }

  public realpath(file: string): Promise<string> {
    if (!Object.isNull(this.realpathFailure))
      return Promise.reject(this.realpathFailure);
    const resolved = this.links.get(file) ?? file;
    return this.existing.has(resolved) ? Promise.resolve(resolved) : Promise.reject(ExistingFiles.systemError("ENOENT", `ENOENT: no such file or directory, realpath '${file}'`));
  }
}

@TestClass
export class InstallFolderMoveTests {
  private static readonly TARGET: string = "/Applications/Sample Makers/Sample.app";
  private static readonly STAGING: string = "/Applications/Sample Makers/.4321-Sample.app";
  private static readonly OLD: string = "/Applications/Sample.app";
  private static readonly FOLDER_PROGRAM: string = "/Applications/Sample Makers/Sample.app/Contents/MacOS/Sample";
  private static readonly HOME_COPY: string = "/Users/sample/Applications/Sample Makers/Sample.app";

  @TestMethod
  public async exitsForTheCopyOnlyOnceItsLogIsClosedAfterFlushingIt(): Promise<void> {
    const log = new ClosingMainProcessLog();
    const move = InstallFolderMoveTests.create({ log });

    const moving = move.runAsync();
    await Condition.waitAsync(() => log.flushedAtClose.length === 1);
    const hasExitedWhileClosing = move.app.calls.includes("exit 0");
    log.closing.resolve();
    const isMoving = await moving;

    Assert.isTrue(isMoving);
    Assert.isFalse(hasExitedWhileClosing);
    Assert.areEqual(JSON.stringify([1]), JSON.stringify(log.flushedAtClose));
    Assert.areEqual("exit 0", move.app.calls.at(-1));
  }

  @TestMethod
  public async copiesTheAppIntoItsFolderAndStartsTheCopyWhileTheOldCopyStaysForItsRelaunch(): Promise<void> {
    const move = InstallFolderMoveTests.create();

    const isMoving = await move.runAsync();

    Assert.isTrue(isMoving);
    Assert.areEqual([`/bin/rm -rf ${InstallFolderMoveTests.STAGING}`, `/usr/bin/ditto /Applications/Sample.app ${InstallFolderMoveTests.STAGING}`].join("\n"),
      move.programs.runs.join("\n"));
    Assert.areEqual(`${InstallFolderMoveTests.STAGING} -> ${InstallFolderMoveTests.TARGET}`, move.files.renames.join("\n"));
    Assert.areEqual(0, move.shell.trashed.length);
    Assert.areEqual(["releaseSingleInstanceLock", `relaunch ${InstallFolderMoveTests.TARGET}/Contents/MacOS/Sample ["--hidden"]`, "exit 0"].join("|"),
      move.app.calls.join("|"));
    Assert.areEqual(`Copied /Applications/Sample.app into its install folder, as ${InstallFolderMoveTests.TARGET}, and starts that copy, which moves this one to the Trash.`,
      move.log.lines.join());
    Assert.areEqual(1, move.log.flushed.length);
  }

  @TestMethod
  public async startsTheFoldersCopyWhileTheOldCopyStaysWhenItIsTheSameAppAsNewOrNewer(): Promise<void> {
    for (const version of ["1.2.3", "1.3.0"]) {
      const move = InstallFolderMoveTests.create({ existing: [InstallFolderMoveTests.TARGET],
        bundles: new Map([[InstallFolderMoveTests.OLD, Bundle.sample("1.2.3")], [InstallFolderMoveTests.TARGET, Bundle.sample(version)]]) });

      Assert.isTrue(await move.runAsync(), version);
      Assert.areEqual(["CFBundleIdentifier raw -o - /Applications/Sample.app", `CFBundleIdentifier raw -o - ${InstallFolderMoveTests.TARGET}`,
        "CFBundleShortVersionString raw -o - /Applications/Sample.app", `CFBundleShortVersionString raw -o - ${InstallFolderMoveTests.TARGET}`]
        .map(t => `/usr/bin/plutil -extract ${t}/Contents/Info.plist`).join("\n"), move.programs.runs.join("\n"), version);
      Assert.areEqual(0, move.files.renames.length, version);
      Assert.areEqual(0, move.shell.trashed.length, version);
      Assert.areEqual(`relaunch ${InstallFolderMoveTests.TARGET}/Contents/MacOS/Sample ["--hidden"]`, move.app.calls.find(t => t.startsWith("relaunch")), version);
      Assert.areEqual(`${InstallFolderMoveTests.TARGET} already holds the app, as new as /Applications/Sample.app or newer, so it starts that copy, which moves this one to the Trash.`,
        move.log.lines.join("\n"), version);
    }
  }

  @TestMethod
  public async leavesBothCopiesWhenTheFolderHoldsAnotherAppAnOlderCopyOrAnUnreadableVersion(): Promise<void> {
    const cases: readonly BundleCase[] = [
      new BundleCase("another app", new Map(), new Bundle("com.example.other", "1.2.3"), "com.example.sample and com.example.other, versions 1.2.3 and 1.2.3"),
      new BundleCase("an older copy", new Map(), Bundle.sample("1.2.2"), "com.example.sample and com.example.sample, versions 1.2.3 and 1.2.2"),
      new BundleCase("an unreadable version", new Map(), Bundle.sample("next"), "com.example.sample and com.example.sample, versions 1.2.3 and next")
    ];

    for (const test of cases) {
      const move = InstallFolderMoveTests.create({ existing: [InstallFolderMoveTests.TARGET],
        bundles: new Map([[InstallFolderMoveTests.OLD, Bundle.sample("1.2.3")], [InstallFolderMoveTests.TARGET, test.bundle]]) });

      Assert.isFalse(await move.runAsync(), test.name);
      Assert.areEqual(0, move.files.renames.length + move.app.calls.length + move.shell.trashed.length, test.name);
      Assert.areEqual(`/Applications/Sample.app stays where it is, since ${InstallFolderMoveTests.TARGET} already exists and is not the same app as new or newer: ${test.read}.`,
        move.log.lines.join("\n"), test.name);
    }
  }

  @TestMethod
  public async leavesBothCopiesWhenTheOldCopyIsAPreRelease(): Promise<void> {
    const move = InstallFolderMoveTests.create({ existing: [InstallFolderMoveTests.TARGET],
      bundles: new Map([[InstallFolderMoveTests.OLD, Bundle.sample("1.2.2-beta.1")], [InstallFolderMoveTests.TARGET, Bundle.sample("1.2.3")]]) });

    Assert.isFalse(await move.runAsync());
    Assert.areEqual(0, move.files.renames.length + move.app.calls.length + move.shell.trashed.length);
    Assert.areEqual(`/Applications/Sample.app stays where it is, since ${InstallFolderMoveTests.TARGET} already exists and is not the same app as new or newer: `
      + "com.example.sample and com.example.sample, versions 1.2.2-beta.1 and 1.2.3.", move.log.lines.join("\n"));
  }

  @TestMethod
  public async leavesBothCopiesWhenTheFoldersCopyCantBeRead(): Promise<void> {
    const move = InstallFolderMoveTests.create({ existing: [InstallFolderMoveTests.TARGET], failures: new Map([["/usr/bin/plutil", new Error("plutil: no such file")]]) });

    Assert.isFalse(await move.runAsync());
    Assert.areEqual(0, move.files.renames.length + move.app.calls.length + move.shell.trashed.length);
    Assert.areEqual(`/Applications/Sample.app stays where it is, since ${InstallFolderMoveTests.TARGET} already exists and could not be read: Error: plutil: no such file`,
      move.log.lines.join("\n"));
  }

  @TestMethod
  public async keepsRunningWhereItIsWhenTheTargetAppearsDuringTheCopy(): Promise<void> {
    const move = InstallFolderMoveTests.create();
    move.files.renameFailure = new Error(`ENOTEMPTY: directory not empty, rename '${InstallFolderMoveTests.STAGING}' -> '${InstallFolderMoveTests.TARGET}'`);

    Assert.isFalse(await move.runAsync());
    Assert.areEqual(`/bin/rm -rf ${InstallFolderMoveTests.STAGING}`, move.programs.runs.at(-1));
    Assert.areEqual(0, move.shell.trashed.length + move.app.calls.length);
    Assert.areEqual(`/Applications/Sample.app could not be copied to ${InstallFolderMoveTests.TARGET}, so it keeps running where it is: `
      + `Error: ENOTEMPTY: directory not empty, rename '${InstallFolderMoveTests.STAGING}' -> '${InstallFolderMoveTests.TARGET}'`, move.log.lines.join("\n"));
  }

  @TestMethod
  public async keepsRunningWhereItIsWhenItCantWriteTheFolder(): Promise<void> {
    const move = InstallFolderMoveTests.create({ failures: new Map([["/usr/bin/ditto", new Error("ditto: /Applications/Sample Makers: Permission denied")]]) });

    const isMoving = await move.runAsync();

    Assert.isFalse(isMoving);
    Assert.areEqual(`/bin/rm -rf ${InstallFolderMoveTests.STAGING}`, move.programs.runs.at(-1));
    Assert.areEqual(0, move.shell.trashed.length + move.app.calls.length);
    Assert.areEqual(`/Applications/Sample.app could not be copied to ${InstallFolderMoveTests.TARGET}, so it keeps running where it is: `
      + "Error: ditto: /Applications/Sample Makers: Permission denied", move.log.lines.join("\n"));
  }

  @TestMethod
  public async removesTheUnfinishedCopiesOfProcessesThatAreGoneBeforeItCopies(): Promise<void> {
    const move = InstallFolderMoveTests.create({ processes: new Map([[18, null], [19, ExistingFiles.systemError("EPERM", "kill EPERM")]]) });
    move.files.folders.set("/Applications/Sample Makers", [".17-Sample.app", ".18-Sample.app", ".19-Sample.app", ".0-Sample.app", ".x-Sample.app", ".17-Other.app", "17-Sample.app",
      "Other.app"]);

    Assert.isTrue(await move.runAsync());
    Assert.areEqual(["/bin/rm -rf /Applications/Sample Makers/.17-Sample.app", `/bin/rm -rf ${InstallFolderMoveTests.STAGING}`,
      `/usr/bin/ditto /Applications/Sample.app ${InstallFolderMoveTests.STAGING}`].join("\n"), move.programs.runs.join("\n"));
    Assert.areEqual("17,18,19", move.probed.join());
  }

  @TestMethod
  public async logsAnUnfinishedCopyOfAGoneProcessItCantRemoveAndStillMoves(): Promise<void> {
    const move = InstallFolderMoveTests.create({ failures: new Map([["/bin/rm -rf /Applications/Sample Makers/.17-", new Error("rm: Operation not permitted")]]) });
    move.files.folders.set("/Applications/Sample Makers", [".17-Sample.app"]);

    Assert.isTrue(await move.runAsync());
    Assert.areEqual("The unfinished copy /Applications/Sample Makers/.17-Sample.app could not be removed: Error: rm: Operation not permitted", move.log.lines.at(0));
    Assert.areEqual(`${InstallFolderMoveTests.STAGING} -> ${InstallFolderMoveTests.TARGET}`, move.files.renames.join());
  }

  @TestMethod
  public async keepsRunningWhereItIsWhenItCantListTheFolder(): Promise<void> {
    const move = InstallFolderMoveTests.create();
    move.files.readdirFailure = ExistingFiles.systemError("EACCES", "EACCES: permission denied, scandir '/Applications/Sample Makers'");

    Assert.isFalse(await move.runAsync());
    Assert.areEqual(`/bin/rm -rf ${InstallFolderMoveTests.STAGING}`, move.programs.runs.join());
    Assert.areEqual(`/Applications/Sample.app could not be copied to ${InstallFolderMoveTests.TARGET}, so it keeps running where it is: `
      + "Error: EACCES: permission denied, scandir '/Applications/Sample Makers'", move.log.lines.join("\n"));
  }

  @TestMethod
  public async logsAnUnfinishedCopyItCantRemove(): Promise<void> {
    const move = InstallFolderMoveTests.create({ failures: new Map([["/bin/rm", new Error("rm: Operation not permitted")]]) });

    Assert.isFalse(await move.runAsync());
    Assert.areEqual(`The unfinished copy ${InstallFolderMoveTests.STAGING} could not be removed: Error: rm: Operation not permitted`, move.log.lines.at(-1));
  }

  @TestMethod
  public async startsTheFoldersCopyWhenTheOldCopyIsTheSamePreRelease(): Promise<void> {
    const move = InstallFolderMoveTests.create({ existing: [InstallFolderMoveTests.TARGET],
      bundles: new Map([[InstallFolderMoveTests.OLD, Bundle.sample("1.2.3-beta.1")], [InstallFolderMoveTests.TARGET, Bundle.sample("1.2.3-beta.1")]]) });

    Assert.isTrue(await move.runAsync());
    Assert.areEqual(`relaunch ${InstallFolderMoveTests.TARGET}/Contents/MacOS/Sample ["--hidden"]`, move.app.calls.find(t => t.startsWith("relaunch")));
  }

  @TestMethod
  public async trashesTheOldCopyWhenTheFoldersCopyStartsAsTheSameAppAsNewOrNewer(): Promise<void> {
    const cases: readonly VersionCase[] = [new VersionCase("1.2.3", "1.2.3"), new VersionCase("1.2.3", "1.3.0"), new VersionCase("1.2.3-beta.1", "1.2.3-beta.1")];

    for (const test of cases) {
      const move = InstallFolderMoveTests.create({ program: InstallFolderMoveTests.FOLDER_PROGRAM, existing: [InstallFolderMoveTests.OLD, InstallFolderMoveTests.TARGET],
        bundles: new Map([[InstallFolderMoveTests.OLD, Bundle.sample(test.old)], [InstallFolderMoveTests.TARGET, Bundle.sample(test.version)]]) });

      Assert.isFalse(await move.runAsync(), test.version);
      Assert.areEqual(InstallFolderMoveTests.OLD, move.shell.trashed.join(), test.version);
      Assert.areEqual(`${InstallFolderMoveTests.TARGET} holds the app, as new as ${InstallFolderMoveTests.OLD} or newer, so the old copy, ${InstallFolderMoveTests.OLD}, was moved to the Trash.`,
        move.log.lines.join(), test.version);
      Assert.areEqual(0, move.app.calls.length + move.files.renames.length, test.version);
    }
  }

  @TestMethod
  public async keepsTheOldCopyWhenItIsNewerAnotherAppAPreReleaseOrUnreadable(): Promise<void> {
    const cases: readonly BundleCase[] = [
      new BundleCase("newer", new Map(), Bundle.sample("1.3.0")),
      new BundleCase("another app", new Map(), new Bundle("com.example.other", "1.2.3")),
      new BundleCase("a pre-release", new Map(), Bundle.sample("1.2.2-beta.1")),
      new BundleCase("unreadable", new Map([["/usr/bin/plutil", new Error("plutil failed")]]), Bundle.sample("1.2.3"))
    ];

    for (const test of cases) {
      const move = InstallFolderMoveTests.create({ program: InstallFolderMoveTests.FOLDER_PROGRAM, existing: [InstallFolderMoveTests.OLD, InstallFolderMoveTests.TARGET], failures: test.failures,
        bundles: new Map([[InstallFolderMoveTests.OLD, test.bundle], [InstallFolderMoveTests.TARGET, Bundle.sample("1.2.3")]]) });

      Assert.isFalse(await move.runAsync(), test.name);
      Assert.areEqual(0, move.shell.trashed.length + move.app.calls.length, test.name);
      Assert.isTrue(move.log.lines.join().startsWith(`${InstallFolderMoveTests.OLD} stays where it is, since ${InstallFolderMoveTests.TARGET} already exists and `), test.name);
    }
  }

  @TestMethod
  public async keepsAnOldCopyThatIsALink(): Promise<void> {
    const move = InstallFolderMoveTests.create({ program: InstallFolderMoveTests.FOLDER_PROGRAM, existing: [InstallFolderMoveTests.TARGET],
      bundles: new Map([[InstallFolderMoveTests.TARGET, Bundle.sample("1.2.3")]]) });
    move.files.links.set(InstallFolderMoveTests.OLD, InstallFolderMoveTests.TARGET);

    Assert.isFalse(await move.runAsync());
    Assert.areEqual(0, move.programs.runs.length + move.shell.trashed.length + move.app.calls.length);
    Assert.areEqual(`${InstallFolderMoveTests.OLD} stays where it is, since it is not a copy of its own beside ${InstallFolderMoveTests.TARGET}: it resolves to ${InstallFolderMoveTests.TARGET}.`,
      move.log.lines.join());
  }

  @TestMethod
  public async logsTheOldCopyWhenItCantGoToTheTrash(): Promise<void> {
    const move = InstallFolderMoveTests.create({ program: InstallFolderMoveTests.FOLDER_PROGRAM, existing: [InstallFolderMoveTests.OLD, InstallFolderMoveTests.TARGET],
      bundles: new Map([[InstallFolderMoveTests.OLD, Bundle.sample("1.2.3")], [InstallFolderMoveTests.TARGET, Bundle.sample("1.2.3")]]) });
    move.shell.trashFailure = new Error("The Trash is unavailable");

    Assert.isFalse(await move.runAsync());
    Assert.areEqual(`${InstallFolderMoveTests.TARGET} holds the app, but the old copy, ${InstallFolderMoveTests.OLD}, could not be moved to the Trash: Error: The Trash is unavailable`,
      move.log.lines.join());
  }

  @TestMethod
  public async trashesBothTheOldAndTheHomeFoldersCopiesWhenTheFoldersCopyStarts(): Promise<void> {
    const move = InstallFolderMoveTests.create({ program: InstallFolderMoveTests.FOLDER_PROGRAM, home: "/Users/sample",
      existing: [InstallFolderMoveTests.OLD, InstallFolderMoveTests.HOME_COPY, InstallFolderMoveTests.TARGET],
      bundles: new Map([[InstallFolderMoveTests.OLD, Bundle.sample("1.2.3")], [InstallFolderMoveTests.HOME_COPY, Bundle.sample("1.2.3")],
        [InstallFolderMoveTests.TARGET, Bundle.sample("1.2.3")]]) });

    Assert.isFalse(await move.runAsync());
    Assert.areEqual([InstallFolderMoveTests.OLD, InstallFolderMoveTests.HOME_COPY].join(), move.shell.trashed.join());
  }

  @TestMethod
  public async trashesTheHomeFoldersCopyWhenTheFoldersCopyStartsAsTheSameAppAsNewOrNewer(): Promise<void> {
    for (const version of ["1.2.3", "1.3.0"]) {
      const move = InstallFolderMoveTests.create({ program: InstallFolderMoveTests.FOLDER_PROGRAM, home: "/Users/sample", existing: [InstallFolderMoveTests.HOME_COPY, InstallFolderMoveTests.TARGET],
        bundles: new Map([[InstallFolderMoveTests.HOME_COPY, Bundle.sample("1.2.3")], [InstallFolderMoveTests.TARGET, Bundle.sample(version)]]) });

      Assert.isFalse(await move.runAsync(), version);
      Assert.areEqual(InstallFolderMoveTests.HOME_COPY, move.shell.trashed.join(), version);
      Assert.areEqual(`${InstallFolderMoveTests.TARGET} holds the app, as new as ${InstallFolderMoveTests.HOME_COPY} or newer, so the copy in the home folder's Applications was moved to the Trash.`,
        move.log.lines.join(), version);
      Assert.areEqual(0, move.app.calls.length + move.files.renames.length, version);
    }
  }

  @TestMethod
  public async keepsTheHomeFoldersCopyWhenItIsNewerAnotherAppOrUnreadable(): Promise<void> {
    const cases: readonly BundleCase[] = [
      new BundleCase("newer", new Map(), Bundle.sample("1.3.0")),
      new BundleCase("another app", new Map(), new Bundle("com.example.other", "1.2.3")),
      new BundleCase("a pre-release", new Map(), Bundle.sample("1.2.4-beta.1")),
      new BundleCase("unreadable", new Map([["/usr/bin/plutil", new Error("plutil failed")]]), Bundle.sample("1.2.3"))
    ];

    for (const test of cases) {
      const move = InstallFolderMoveTests.create({ program: InstallFolderMoveTests.FOLDER_PROGRAM, home: "/Users/sample", existing: [InstallFolderMoveTests.HOME_COPY, InstallFolderMoveTests.TARGET], failures: test.failures,
        bundles: new Map([[InstallFolderMoveTests.HOME_COPY, test.bundle], [InstallFolderMoveTests.TARGET, Bundle.sample("1.2.3")]]) });

      Assert.isFalse(await move.runAsync(), test.name);
      Assert.areEqual(0, move.shell.trashed.length + move.app.calls.length, test.name);
      Assert.isTrue(move.log.lines.join().startsWith(`${InstallFolderMoveTests.HOME_COPY} stays where it is, since ${InstallFolderMoveTests.TARGET} already exists and `), test.name);
    }
  }

  @TestMethod
  public async keepsAHomeFoldersCopyThatIsTheRunningAppOrReachedThroughALink(): Promise<void> {
    const elsewhere = "/Volumes/Apps/Sample Makers/Sample.app";
    const cases: readonly LinkCase[] = [
      new LinkCase("a linked Applications or install folder", "/Users/sample", InstallFolderMoveTests.HOME_COPY, InstallFolderMoveTests.TARGET),
      new LinkCase("a link to another copy", "/Users/sample", InstallFolderMoveTests.HOME_COPY, elsewhere),
      new LinkCase("a home folder at the root", "/", InstallFolderMoveTests.TARGET, null)
    ];

    for (const test of cases) {
      const move = InstallFolderMoveTests.create({ program: InstallFolderMoveTests.FOLDER_PROGRAM, home: test.home, existing: [InstallFolderMoveTests.TARGET, elsewhere],
        bundles: new Map([[test.copy, Bundle.sample("1.2.3")], [InstallFolderMoveTests.TARGET, Bundle.sample("1.2.3")]]) });
      if (!Object.isNull(test.linked))
        move.files.links.set(test.copy, test.linked);

      Assert.isFalse(await move.runAsync(), test.name);
      Assert.areEqual(0, move.programs.runs.length + move.shell.trashed.length + move.app.calls.length, test.name);
      Assert.areEqual(`${test.copy} stays where it is, since it is not a copy of its own beside ${InstallFolderMoveTests.TARGET}: it resolves to ${test.linked ?? test.copy}.`,
        move.log.lines.join(), test.name);
    }
  }

  @TestMethod
  public async readsNothingWhenTheHomeFolderHoldsNoCopy(): Promise<void> {
    const move = InstallFolderMoveTests.create({ program: InstallFolderMoveTests.FOLDER_PROGRAM, home: "/Users/sample" });

    Assert.isFalse(await move.runAsync());
    Assert.areEqual(0, move.programs.runs.length + move.shell.trashed.length + move.log.lines.length);
  }

  @TestMethod
  public async logsTheHomeFoldersCopyWhenItCantGoToTheTrash(): Promise<void> {
    const move = InstallFolderMoveTests.create({ program: InstallFolderMoveTests.FOLDER_PROGRAM, home: "/Users/sample", existing: [InstallFolderMoveTests.HOME_COPY, InstallFolderMoveTests.TARGET],
      bundles: new Map([[InstallFolderMoveTests.HOME_COPY, Bundle.sample("1.2.3")], [InstallFolderMoveTests.TARGET, Bundle.sample("1.2.3")]]) });
    move.shell.trashFailure = new Error("The Trash is unavailable");

    Assert.isFalse(await move.runAsync());
    Assert.areEqual(`${InstallFolderMoveTests.TARGET} holds the app, but the copy in the home folder's Applications, ${InstallFolderMoveTests.HOME_COPY}, could not be moved to the Trash: `
      + "Error: The Trash is unavailable", move.log.lines.join());
  }

  @TestMethod
  public async logsThatItCantLookForAHomeFoldersCopyWhenHomeIsUnsetOrRelative(): Promise<void> {
    const cases: readonly LinkCase[] = [new LinkCase("unset", String.empty, InstallFolderMoveTests.HOME_COPY, null),
      new LinkCase("relative", "Users/sample", InstallFolderMoveTests.HOME_COPY, null)];

    for (const test of cases) {
      const move = InstallFolderMoveTests.create({ program: InstallFolderMoveTests.FOLDER_PROGRAM, home: test.home === String.empty ? null : test.home,
        existing: [InstallFolderMoveTests.TARGET, "Users/sample/Applications/Sample Makers/Sample.app"] });

      Assert.isFalse(await move.runAsync(), test.name);
      Assert.areEqual(0, move.programs.runs.length + move.shell.trashed.length + move.app.calls.length, test.name);
      Assert.areEqual(`${InstallFolderMoveTests.TARGET} holds the app, but a copy in the home folder's Applications couldn't be looked for, since HOME is `
        + (test.home === String.empty ? "unset." : "not an absolute path: Users/sample."), move.log.lines.join(), test.name);
    }
  }

  @TestMethod
  public async logsAndKeepsACopyItCantResolveForAnyReasonButItsAbsence(): Promise<void> {
    const move = InstallFolderMoveTests.create({ program: InstallFolderMoveTests.FOLDER_PROGRAM, existing: [InstallFolderMoveTests.OLD, InstallFolderMoveTests.TARGET] });
    move.files.realpathFailure = ExistingFiles.systemError("EACCES", "EACCES: permission denied, realpath '/Applications/Sample.app'");

    Assert.isFalse(await move.runAsync());
    Assert.areEqual(0, move.programs.runs.length + move.shell.trashed.length + move.app.calls.length);
    Assert.areEqual([InstallFolderMoveTests.OLD, InstallFolderMoveTests.HOME_COPY].map(t => `${t} stays where it is, since it couldn't be compared with ${InstallFolderMoveTests.TARGET}: `
      + "Error: EACCES: permission denied, realpath '/Applications/Sample.app'").join("\n"), move.log.lines.join("\n"));
  }

  @TestMethod
  public async leavesEveryOtherCopyWhereItIs(): Promise<void> {
    const cases: readonly OtherCopyCase[] = [
      new OtherCopyCase("development build", { isPackaged: false }),
      new OtherCopyCase("Windows", { platform: "win32" }),
      new OtherCopyCase("no folder", { installFolder: null }),
      new OtherCopyCase("already in the folder", { program: `${InstallFolderMoveTests.TARGET}/Contents/MacOS/Sample` }),
      new OtherCopyCase("elsewhere", { program: "/Users/sample/Applications/Sample.app/Contents/MacOS/Sample" }),
      new OtherCopyCase("translocated", { program: "/private/var/folders/xy/abc/T/AppTranslocation/0A1B2C3D/d/Sample.app/Contents/MacOS/Sample" }),
      new OtherCopyCase("inside another folder of Applications", { program: "/Applications/Other/Sample.app/Contents/MacOS/Sample" }),
      new OtherCopyCase("another name", { program: "/Applications/Sample 2.app/Contents/MacOS/Sample" })
    ];

    for (const test of cases) {
      const move = InstallFolderMoveTests.create(test.options);

      Assert.isFalse(await move.runAsync(), test.name);
      Assert.areEqual(0, move.programs.runs.length + move.app.calls.length + move.shell.trashed.length, test.name);
    }
  }

  private static create(given: Partial<MoveOptions> = {}): {
    runAsync: () => Promise<boolean>, app: FakeApplicationHost, shell: FakeShellHost, programs: ScriptedPrograms, files: ExistingFiles, log: FakeMainProcessLog,
    probed: readonly number[] } {
    const options: MoveOptions = Object.assign(new MoveOptions(), given);
    const app = new FakeApplicationHost(true, true);
    void app.becomeReadyAsync();
    const shell = new FakeShellHost();
    const programs = new ScriptedPrograms(options.failures, options.bundles);
    const files = new ExistingFiles(options.existing);
    const log = options.log;
    const program = options.program;
    const probed: number[] = [];
    const processes = options.processes;
    const move = new InstallFolderMove(app, shell, {
      platform: options.platform,
      execPath: program,
      argv: [program, "--hidden"],
      env: Object.isNull(options.home) ? {} : { HOME: options.home },
      processId: 4321,
      programs,
      files,
      probeProcess: processId => {
        probed.push(processId);
        const failure = processes.get(processId);
        if (Object.isUndefined(failure))
          throw ExistingFiles.systemError("ESRCH", "kill ESRCH");
        if (!Object.isNull(failure))
          throw failure;
      }
    }, log);
    return { runAsync: () => move.runAsync(options.isPackaged, "Sample", options.installFolder), app, shell, programs, files, log, probed };
  }
}
