/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { BuildException } from "../../../src/exceptions/build.exception.js";
import { ProcessResult } from "../../../src/models/processes/process-result.js";
import { StartMenuEntry } from "../../../src/services/packaging/start-menu-entry.js";
import { FolderCreation } from "../../../src/services/files/folder-creation.js";
import { SmokeRunnerFixture } from "../../fixtures/smoke-runner.fixture.js";

@TestClass
export class StartMenuEntryTests {
  private static readonly PROGRAM: string = "C:\\Programs\\Sample App.exe";
  private static readonly SUCCEEDED: ProcessResult = new ProcessResult(0, String.empty, String.empty);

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
  public async checksAnUpdateAndRemovesTheEntriesItPlacedForItAsync(): Promise<void> {
    await StartMenuEntryTests.withFolderAsync(async folder => {
      const placed: string[] = [];

      await StartMenuEntryTests.createEntry(StartMenuEntryTests.createRunner(), folder, null).requireUpdateAsync(StartMenuEntryTests.PROGRAM, async () => {
        placed.push(...await StartMenuEntryTests.listAsync(folder));
        return StartMenuEntryTests.SUCCEEDED;
      });

      Assert.areEqual("Sample App.lnk,Smoke Neighbour.lnk,Smoke Neighbour.lnk", placed.join());
      Assert.areEqual("Sample App.lnk", (await StartMenuEntryTests.listAsync(folder)).join());
    });
  }

  @TestMethod
  public async refusesAnUpdateThatFailsLeavesAnEmptyFolderOrTakesWhatIsNotTheAppsEntryAsync(): Promise<void> {
    await StartMenuEntryTests.withFolderAsync(async folder => {
      const menu = path.join(StartMenuEntryTests.locatePrograms(folder), "Sample Makers");
      const entry = StartMenuEntryTests.createEntry(StartMenuEntryTests.createRunner(), folder, "Sample Makers");

      const failed = await Assert.throwsAsync(() => entry.requireUpdateAsync(StartMenuEntryTests.PROGRAM, () => Promise.resolve(new ProcessResult(2, String.empty, "refused"))), BuildException);
      const emptied = await Assert.throwsAsync(() => entry.requireUpdateAsync(StartMenuEntryTests.PROGRAM, async () => {
        await rm(menu, { recursive: true });
        await mkdir(menu);
        return StartMenuEntryTests.SUCCEEDED;
      }), BuildException);
      const taken = await Assert.throwsAsync(() => entry.requireUpdateAsync(StartMenuEntryTests.PROGRAM, async () => {
        await rm(menu, { recursive: true });
        return StartMenuEntryTests.SUCCEEDED;
      }), BuildException);

      Assert.isTrue(failed.message.includes("refused"), failed.message);
      Assert.areEqual(`The install left ${menu} in the Start menu, with nothing in it.`, emptied.message);
      Assert.areEqual(`The update removed ${path.join(menu, "Smoke Neighbour.lnk")}, which isn't the app's Start menu entry.`, taken.message);
    });
  }

  @TestMethod
  public async refusesAnUninstallThatTakesAShortcutToAnotherProgramAsync(): Promise<void> {
    await StartMenuEntryTests.withFolderAsync(async folder => {
      const shortcut = path.join(StartMenuEntryTests.locatePrograms(folder), "Sample App.lnk");
      const entry = StartMenuEntryTests.createEntry(new SmokeRunnerFixture(), folder, "Sample Makers");

      await entry.requireOtherKeptAsync();
      await entry.placeOtherAsync(process.execPath);
      await entry.requireOtherKeptAsync();
      const isRemoved = !existsSync(shortcut);
      await entry.placeOtherAsync(process.execPath);
      await writeFile(shortcut, "changed");
      const changed = await Assert.throwsAsync(() => entry.requireOtherKeptAsync(), BuildException);
      await rm(shortcut);
      const removed = await Assert.throwsAsync(() => entry.requireOtherKeptAsync(), BuildException);

      Assert.isTrue(isRemoved);
      Assert.areEqual(`The uninstall removed or changed ${shortcut}, though it started another program.`, changed.message);
      Assert.areEqual(changed.message, removed.message);
    });
  }

  @TestMethod
  public async saysWhenAShortcutToAnotherProgramCannotBeCreatedAsync(): Promise<void> {
    await StartMenuEntryTests.withFolderAsync(async folder => {
      const runner = new SmokeRunnerFixture();
      runner.answer = () => new ProcessResult(1, String.empty, "no shell");

      const error = await Assert.throwsAsync(() => StartMenuEntryTests.createEntry(runner, folder, "Sample Makers").placeOtherAsync(process.execPath), BuildException);

      Assert.areEqual(`${path.join(StartMenuEntryTests.locatePrograms(folder), "Sample App.lnk")} could not be created: powershell.exe exited with 1:\nno shell`, error.message);
    });
  }

  private static locatePrograms(folder: string): string {
    return path.join(folder, "roaming", "Microsoft", "Windows", "Start Menu", "Programs");
  }

  private static createEntry(runner: SmokeRunnerFixture, folder: string, menuFolder: string | null): StartMenuEntry {
    return new StartMenuEntry(runner, {}, path.join(folder, "roaming"), "Sample App", menuFolder, folder);
  }

  private static createRunner(): SmokeRunnerFixture {
    const runner = new SmokeRunnerFixture();
    runner.answer = () => new ProcessResult(0, `${StartMenuEntryTests.PROGRAM}\r\n`, String.empty);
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
