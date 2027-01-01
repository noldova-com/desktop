/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync, writeFileSync } from "node:fs";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { BuildException } from "../../../src/exceptions/build.exception.js";
import { ProcessResult } from "../../../src/models/processes/process-result.js";
import { StartMenuEntry } from "../../../src/services/packaging/start-menu-entry.js";
import { FolderCreation } from "../../../src/services/files/folder-creation.js";
import { HeldShortcutRunnerFixture } from "../../fixtures/held-shortcut-runner.fixture.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";
import { ReadShortcutRunnerFixture } from "../../fixtures/read-shortcut-runner.fixture.js";
import { SmokeRunnerFixture } from "../../fixtures/smoke-runner.fixture.js";

@TestClass
export class StartMenuEntryTests {
  private static readonly PROGRAM: string = "C:\\Programs\\Sample App.exe";

  @TestMethod
  public async removesOnlyTheExactTestProgramAndSkipsAnAbsentShortcutAsync(): Promise<void> {
    await StartMenuEntryTests.withFolderAsync(async folder => {
      const shortcut = path.join(StartMenuEntryTests.locatePrograms(folder), "Sample App.lnk");
      const program = path.join(folder, "Sample App.exe");
      const runner = new SmokeRunnerFixture();
      const environment = { APPDATA: path.join(folder, "roaming") };
      await writeFile(shortcut, path.join(folder, "other", "Sample App.exe"));

      await StartMenuEntry.removeTestShortcutAsync(runner, environment, folder, program);
      Assert.areEqual(path.join(folder, "other", "Sample App.exe"), await readFile(shortcut, "utf8"));

      await writeFile(shortcut, program.toUpperCase());
      await StartMenuEntry.removeTestShortcutAsync(runner, environment, folder, program);
      Assert.areEqual(0, (await StartMenuEntryTests.listAsync(folder)).length);
      await StartMenuEntry.removeTestShortcutAsync(runner, environment, folder, program);
      Assert.areEqual(3, runner.captured.length);
    });
  }

  @TestMethod
  @TestData("NOLDOVA_DESKTOP_SHORTCUT", "read")
  @TestData("NOLDOVA_DESKTOP_SHORTCUT_REMOVED", "checked and removed")
  public async leavesATestShortcutThatCannotBeReadOrRemovedAsync(variable: string, step: string): Promise<void> {
    await StartMenuEntryTests.withFolderAsync(async folder => {
      const shortcut = path.join(StartMenuEntryTests.locatePrograms(folder), "Sample App.lnk");
      const program = path.join(folder, "Sample App.exe");
      const runner = new SmokeRunnerFixture();
      runner.answer = (_name, _arguments, environment) => Object.isUndefined(environment?.[variable]) ? null : new ProcessResult(1, String.empty, "no shell");
      await writeFile(shortcut, program);

      const error = await Assert.throwsAsync(() => StartMenuEntry.removeTestShortcutAsync(runner, { APPDATA: path.join(folder, "roaming") }, folder, program), BuildException);

      Assert.areEqual(`${shortcut} could not be ${step}: powershell.exe exited with 1:\nno shell`, error.message);
      Assert.areEqual(program, await readFile(shortcut, "utf8"));
    });
  }

  @TestMethod
  @PlatformFixture.windowsOnly()
  @TestData("Sample App.lnk", "C:\\Programs\\Sample App.exe", false)
  @TestData("Sample App.lnk", "C:\\Programs\\Sample App.exe", true)
  @TestData("Sample App.lnk", "C:\\Other\\Sample App.exe", false)
  @TestData("Sample App.lnk", "C:\\Other\\Sample App.exe", true)
  @TestData("Sample Makers\\Sample App.lnk", "\\\\offline.invalid\\apps\\Sample App.exe", false)
  @TestData("Sample Makers\\Sample App.lnk", "\\\\offline.invalid\\apps\\Sample App.exe", true)
  @TestData("Sample Makers\\Sample App.lnk", "C:\\Other\\Sample App.exe", false)
  @TestData("Sample Makers\\Sample App.lnk", "C:\\Other\\Sample App.exe", true)
  public async holdsAShortcutInItsPlaceFromTheCheckToItsRemovalAsync(file: string, target: string, isStopped: boolean): Promise<void> {
    await StartMenuEntryTests.withFolderAsync(async folder => {
      const shortcut = path.join(StartMenuEntryTests.locatePrograms(folder), file);
      const isEarlier = file.includes("\\");
      const own = isEarlier ? "\\\\offline.invalid\\apps\\Sample App.exe" : StartMenuEntryTests.PROGRAM;
      const runner = new HeldShortcutRunnerFixture(shortcut, path.join(folder, "attempts.txt"), isStopped, target);
      await mkdir(path.dirname(shortcut), { recursive: true });
      await rm(shortcut, { force: true });
      await runner.createAsync(shortcut, own, folder);
      const removeAsync = async (): Promise<void> => {
        if (isEarlier)
          await new StartMenuEntry(runner, process.env, path.join(folder, "roaming"), "Sample App", "Sample Makers", folder, StartMenuEntryTests.PROGRAM)
            .removeMadeUpAsync();
        else
          await StartMenuEntry.removeTestShortcutAsync(runner, { ...process.env, APPDATA: path.join(folder, "roaming") }, folder, StartMenuEntryTests.PROGRAM);
      };
      if (isEarlier)
        await rm(path.join(StartMenuEntryTests.locatePrograms(folder), "Sample App.lnk"));

      const message = isStopped ? (await Assert.throwsAsync(removeAsync, BuildException)).message : await removeAsync().then(() => String.empty);

      Assert.areEqual(isStopped, message.startsWith(`${shortcut} could not be checked and removed: powershell.exe exited with 9:`), message);
      Assert.areEqual("write refused,move refused,delete refused", (await readFile(path.join(folder, "attempts.txt"), "utf8")).trim().split(/\r?\n/u).join());
      Assert.areEqual(isStopped || target !== own, existsSync(shortcut));
      if (existsSync(shortcut))
        Assert.areEqual(runner.placed, (await stat(shortcut, { bigint: true })).ino);
    });
  }

  @TestMethod
  @PlatformFixture.windowsOnly()
  public async passesOverAnotherProgramsShortcutThatAReaderHoldsAsync(): Promise<void> {
    await StartMenuEntryTests.withFolderAsync(async folder => {
      const programs = StartMenuEntryTests.locatePrograms(folder);
      const shortcut = path.join(programs, "Sample App.lnk");
      const earlier = path.join(programs, "Sample Makers", "Sample App.lnk");
      const environment = { ...process.env, APPDATA: path.join(folder, "roaming") };
      const runner = new ReadShortcutRunnerFixture(shortcut);
      await rm(shortcut);
      await mkdir(path.dirname(earlier));
      await runner.createAsync(shortcut, "C:\\Other\\Sample App.exe", folder);
      await runner.createAsync(earlier, "\\\\offline.invalid\\apps\\Sample App.exe", folder);
      const placed = await readFile(shortcut);

      const removed = await new StartMenuEntry(runner, environment, path.join(folder, "roaming"), "Sample App", "Sample Makers", folder, StartMenuEntryTests.PROGRAM)
        .removeMadeUpAsync();
      await StartMenuEntry.removeTestShortcutAsync(runner, environment, folder, StartMenuEntryTests.PROGRAM);

      Assert.areEqual(earlier, removed.join());
      Assert.isTrue(placed.equals(await readFile(shortcut)));
      Assert.areEqual("Sample App.lnk", (await StartMenuEntryTests.listAsync(folder)).join());
      await runner.createAsync(shortcut, StartMenuEntryTests.PROGRAM, folder);
      const error = await Assert.throwsAsync(() => StartMenuEntry.removeTestShortcutAsync(runner, environment, folder, StartMenuEntryTests.PROGRAM), BuildException);
      Assert.isTrue(error.message.startsWith(`${shortcut} could not be checked and removed: powershell.exe exited with 1:`), error.message);
      Assert.isTrue(existsSync(shortcut));
    });
  }

  @TestMethod
  public async refusesToLookForTestShortcutsWithoutAnAbsoluteStartMenuLocationAsync(): Promise<void> {
    const runner = new SmokeRunnerFixture();

    for (const environment of [{}, { APPDATA: "relative" }]) {
      const error = await Assert.throwsAsync(() => StartMenuEntry.removeTestShortcutAsync(runner, environment, process.cwd(), process.execPath), BuildException);

      Assert.areEqual("APPDATA must name the folder that holds the user's Start menu.", error.message);
    }
    Assert.areEqual(0, runner.captured.length);
  }

  @TestMethod
  public async placesNoEarlierShortcutForAnAppThatNamesNoFolderAsync(): Promise<void> {
    await StartMenuEntryTests.withFolderAsync(async folder => {
      const runner = new SmokeRunnerFixture();

      await StartMenuEntryTests.createEntry(runner, folder, null).placeEarlierAsync();

      Assert.areEqual("Sample App.lnk", (await readdir(StartMenuEntryTests.locatePrograms(folder))).join());
      Assert.areEqual(0, runner.captured.length);
    });
  }

  @TestMethod
  public async checksAnUpdateAndRemovesOnlyTheFilesItPlacedForItAsync(): Promise<void> {
    await StartMenuEntryTests.withFolderAsync(async folder => {
      const placed: string[] = [];
      const pins = StartMenuEntryTests.locatePins(folder);
      await mkdir(pins, { recursive: true });
      await writeFile(path.join(pins, "Smoke Neighbour.lnk"), "the person's");
      const entry = StartMenuEntryTests.createEntry(StartMenuEntryTests.createRunner(), folder, null);

      await entry.requireUpdateAsync(StartMenuEntryTests.PROGRAM, async () => {
        placed.push(...await StartMenuEntryTests.listAsync(folder));
      }, StartMenuEntryTests.refuseAsync);

      Assert.areEqual("Sample App.lnk,Smoke Neighbour #.lnk,Smoke Neighbour #.lnk,Smoke Neighbour.lnk", placed.map(StartMenuEntryTests.withoutId).join());
      Assert.areEqual("Sample App.lnk,Smoke Neighbour.lnk", (await StartMenuEntryTests.listAsync(folder)).join());
      Assert.areEqual("the person's", await readFile(path.join(pins, "Smoke Neighbour.lnk"), "utf8"));
    });
  }

  @TestMethod
  public async removesTheNeighbourWhenTheTaskbarPinCannotBePlacedAsync(): Promise<void> {
    await StartMenuEntryTests.withFolderAsync(async folder => {
      const pins = StartMenuEntryTests.locatePins(folder);
      await mkdir(path.dirname(pins), { recursive: true });
      await writeFile(pins, "a file");
      const entry = StartMenuEntryTests.createEntry(StartMenuEntryTests.createRunner(), folder, "Sample Makers");

      await Assert.throwsAsync(() => entry.requireUpdateAsync(StartMenuEntryTests.PROGRAM, StartMenuEntryTests.refuseAsync, StartMenuEntryTests.refuseAsync), Error);

      Assert.areEqual("Sample App.lnk,TaskBar", (await StartMenuEntryTests.listAsync(folder)).join());
    });
  }

  @TestMethod
  public async refusesAnUpdateThatFailsLeavesAnEmptyFolderOrTakesWhatIsNotTheAppsEntryAsync(): Promise<void> {
    await StartMenuEntryTests.withFolderAsync(async folder => {
      const menu = path.join(StartMenuEntryTests.locatePrograms(folder), "Sample Makers");
      const entry = StartMenuEntryTests.createEntry(StartMenuEntryTests.createRunner(), folder, "Sample Makers");
      const updateAsync = (changeAsync: () => Promise<void>): Promise<BuildException> => Assert.throwsAsync(
        () => entry.requireUpdateAsync(StartMenuEntryTests.PROGRAM, changeAsync, () => Promise.resolve()), BuildException);

      const failed = await updateAsync(async () => {
        await rm(path.join(menu, "Sample App.lnk"));
        throw new BuildException("refused");
      });
      const emptied = await updateAsync(async () => {
        await rm(menu, { recursive: true });
        await mkdir(menu);
      });
      const taken = await updateAsync(() => rm(menu, { recursive: true }));

      Assert.areEqual("refused", failed.message);
      Assert.areEqual(`The install left ${menu} in the Start menu, with nothing in it.`, emptied.message);
      Assert.areEqual(`The update removed ${path.join(menu, "Smoke Neighbour #.lnk")}, which isn't the app's Start menu entry.`, StartMenuEntryTests.withoutId(taken.message));
    });
  }

  @TestMethod
  public async refusesAnUpdateThatTakesTheWorkingEntryWhileTheNewOneIsHeldOpenAsync(): Promise<void> {
    await StartMenuEntryTests.withFolderAsync(async folder => {
      const shortcut = path.join(StartMenuEntryTests.locatePrograms(folder), "Sample App.lnk");
      const earlier = path.join(path.dirname(shortcut), "Sample Makers", "Sample App.lnk");
      const entry = StartMenuEntryTests.createEntry(StartMenuEntryTests.createRunner(), folder, "Sample Makers");
      const updateAsync = (changeAsync: (shortcut: string) => Promise<void>): Promise<BuildException> => Assert.throwsAsync(
        () => entry.requireUpdateAsync(StartMenuEntryTests.PROGRAM, StartMenuEntryTests.refuseAsync, changeAsync), BuildException);

      const changed = await updateAsync(t => writeFile(t, "changed"));
      await rm(earlier);
      const taken = await updateAsync(() => rm(earlier));

      Assert.areEqual(`The update changed ${shortcut}, though another process held it open.`, changed.message);
      Assert.areEqual(`The update removed ${earlier}, though it couldn't write ${shortcut}, so the app has no entry that starts it.`, taken.message);
    });
  }

  @TestMethod
  public async refusesAChangeThatTakesAShortcutToAnotherProgramInEitherPlaceAsync(): Promise<void> {
    await StartMenuEntryTests.withFolderAsync(async folder => {
      const shortcut = path.join(StartMenuEntryTests.locatePrograms(folder), "Sample App.lnk");
      const earlier = path.join(path.dirname(shortcut), "Sample Makers", "Sample App.lnk");
      const entry = StartMenuEntryTests.createEntry(StartMenuEntryTests.createRunner(), folder, "Sample Makers");
      const placed: string[] = [];

      const kept = await entry.requireOthersKeptAsync(process.execPath, async () => {
        placed.push(await readFile(shortcut, "utf8"), await readFile(earlier, "utf8"));
      });
      const left = (await readdir(path.dirname(shortcut))).join();
      await writeFile(shortcut, "shortcut");
      const taken = await Assert.throwsAsync(() => entry.requireOthersKeptAsync(process.execPath, async () => {
        await writeFile(shortcut, "changed");
        await rm(earlier);
        await writeFile(path.join(path.dirname(earlier), "Other App.lnk"), "another app's");
      }), BuildException);

      Assert.areEqual([process.execPath, process.execPath].join(), placed.join());
      Assert.areEqual(`An update and an uninstall left ${shortcut}, ${earlier}, which started another program under the app's name.`, kept);
      Assert.areEqual(String.empty, left);
      Assert.areEqual(`An update or uninstall removed or changed ${shortcut}, ${earlier}, though it started another program.`, taken.message);
      Assert.areEqual("Other App.lnk,Sample App.lnk", (await StartMenuEntryTests.listAsync(folder)).join());
      Assert.areEqual("changed", await readFile(shortcut, "utf8"));
    });
  }

  @TestMethod
  @TestData("Sample App.lnk")
  @TestData("Sample Makers/Sample App.lnk")
  public async leavesAShortcutThatSomeoneElsePutInPlaceOfItsOwnBeforeTheCleanupAsync(file: string): Promise<void> {
    await StartMenuEntryTests.withFolderAsync(async folder => {
      const replaced = path.join(StartMenuEntryTests.locatePrograms(folder), ...file.split("/"));
      const runner = new SmokeRunnerFixture();
      runner.answer = (_name, _arguments, environment) => {
        if (environment?.["NOLDOVA_DESKTOP_SHORTCUT_REMOVED"] === replaced)
          writeFileSync(replaced, "another app's");
        return null;
      };

      const message = await StartMenuEntryTests.createEntry(runner, folder, "Sample Makers").requireOthersKeptAsync(process.execPath, () => Promise.resolve());

      Assert.isTrue(message.endsWith(`\n${replaced} changed during the check, so it stays.`), message);
      Assert.areEqual("another app's", await readFile(replaced, "utf8"));
      Assert.areEqual("Sample App.lnk", (await StartMenuEntryTests.listAsync(folder)).join());
    });
  }

  @TestMethod
  public async saysWhenAShortcutToAnotherProgramCannotBeCreatedAsync(): Promise<void> {
    await StartMenuEntryTests.withFolderAsync(async folder => {
      const runner = new SmokeRunnerFixture();
      runner.answer = () => new ProcessResult(1, String.empty, "no shell");

      const error = await Assert.throwsAsync(() => StartMenuEntryTests.createEntry(runner, folder, "Sample Makers").requireOthersKeptAsync(process.execPath, StartMenuEntryTests.refuseAsync),
        BuildException);

      Assert.areEqual(`${path.join(StartMenuEntryTests.locatePrograms(folder), "Sample App.lnk")} could not be created: powershell.exe exited with 1:\nno shell`, error.message);
    });
  }

  private static refuseAsync(): Promise<void> {
    return Promise.reject(new Error("This update must not run."));
  }

  private static withoutId(text: string): string {
    return text.replace(/Smoke Neighbour [0-9a-f-]{36}/u, "Smoke Neighbour #");
  }

  private static locatePins(folder: string): string {
    return path.join(folder, "roaming", "Microsoft", "Internet Explorer", "Quick Launch", "User Pinned", "TaskBar");
  }

  private static locatePrograms(folder: string): string {
    return path.join(folder, "roaming", "Microsoft", "Windows", "Start Menu", "Programs");
  }

  private static createEntry(runner: SmokeRunnerFixture, folder: string, menuFolder: string | null): StartMenuEntry {
    return new StartMenuEntry(runner, {}, path.join(folder, "roaming"), "Sample App", menuFolder, folder, "C:\\Programs\\sample\\Sample App.exe");
  }

  private static createRunner(): SmokeRunnerFixture {
    const runner = new SmokeRunnerFixture();
    runner.answer = (_name, _arguments, environment) => Object.isUndefined(environment?.["NOLDOVA_DESKTOP_SHORTCUT"]) ? null
      : new ProcessResult(0, `${StartMenuEntryTests.PROGRAM}\r\n`, String.empty);
    return runner;
  }

  private static async listAsync(folder: string): Promise<readonly string[]> {
    return (await readdir(folder, { recursive: true, withFileTypes: true })).filter(t => t.isFile()).map(t => t.name).sort();
  }

  private static async withFolderAsync(run: (folder: string) => Promise<void>): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("start-menu-entry-");
    try {
      await mkdir(StartMenuEntryTests.locatePrograms(folder), { recursive: true });
      await writeFile(path.join(StartMenuEntryTests.locatePrograms(folder), "Sample App.lnk"), "shortcut");
      await run(folder);
    }
    finally {
      await rm(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 25 });
    }
  }
}
