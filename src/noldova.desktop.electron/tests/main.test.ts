/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { cp, mkdir, readdir, realpath, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { FolderCreation } from "@noldova/desktop.runtime";

import { ElectronMainFixture } from "./fixtures/electron-main.fixture.js";

class CallFolders {
  public readonly root: string;
  public readonly profile: string;
  public readonly home: string;
  public readonly cache: string;

  public constructor(root: string) {
    this.root = root;
    this.profile = path.join(root, "profile");
    this.home = path.join(root, "home");
    this.cache = path.join(root, "cache");
  }
}

class CommandLineCall {
  private static readonly LIMIT: number = 30_000;

  public readonly code: unknown;
  public readonly errors: string;

  private constructor(code: unknown, errors: string) {
    this.code = code;
    this.errors = errors;
  }

  public static async runAsync(main: string, folders: CallFolders, commandLine: readonly string[]): Promise<CommandLineCall> {
    const started = ElectronMainFixture.startFile(main, ["--no-sandbox", `--user-data-dir=${folders.profile}`, "--command-line", ...commandLine],
      { ...process.env, HOME: folders.home, XDG_CONFIG_HOME: folders.home, XDG_CACHE_HOME: folders.cache, APPDATA: folders.home, LOCALAPPDATA: folders.home,
        DBUS_SESSION_BUS_ADDRESS: "disabled:" });
    let isExited = false;
    let isEnded = false;
    const deadline = Promise.withResolvers<boolean>();
    const timer = setTimeout(() => deadline.resolve(false), CommandLineCall.LIMIT);
    try {
      const exited = started.exited.then(t => {
        isExited = true;
        return t;
      });
      const ended = started.ended.then(() => {
        isEnded = true;
      });
      if (!await Promise.race([Promise.all([exited, ended]).then(() => true), deadline.promise]))
        Assert.fail(`The call did not end within ${String(CommandLineCall.LIMIT / 1000)} seconds: ${isExited ? "it exited" : "it still ran"}, and its output pipe was ${isEnded ? "closed" : "still open"}. ${started.text.errors}`);
      return new CommandLineCall(await exited, started.text.errors);
    }
    finally {
      clearTimeout(timer);
      started.process.kill("SIGKILL");
    }
  }
}

@TestClass
export class MainTests {
  private static readonly PACKAGE: string = path.dirname(path.dirname(fileURLToPath(import.meta.resolve("@noldova/desktop.electron"))));

  @TestMethod
  public async endsACallWhosePackagesCannotLoadWithOneAndLeavesNoProcessNoProfileAndNoHomeAsync(): Promise<void> {
    await MainTests.withFoldersAsync(async folders => {
      const copy = path.join(folders.root, "app", "node_modules", "@noldova", "desktop.electron");
      await cp(await realpath(MainTests.PACKAGE), copy, { recursive: true });

      const call = await CommandLineCall.runAsync(path.join(copy, "main.js"), folders, ["status", "--json"]);

      Assert.areEqual(1, call.code, call.errors);
      Assert.isTrue(call.errors.split("\n").some(t => t.startsWith("The command line could not load: ")), call.errors);
      await MainTests.assertUntouchedAsync(folders);
    });
  }

  @TestMethod
  public async relaysACallWithNoAppRunningToItsExitCodeAndLeavesNoProcessNoProfileAndNoHomeAsync(): Promise<void> {
    await MainTests.withFoldersAsync(async folders => {
      const call = await CommandLineCall.runAsync(path.join(MainTests.PACKAGE, "main.js"), folders, ["status", "--json", "--data-dir", path.join(folders.root, "data")]);

      Assert.areEqual(3, call.code, call.errors);
      await MainTests.assertUntouchedAsync(folders);
    });
  }

  private static async assertUntouchedAsync(folders: CallFolders): Promise<void> {
    Assert.areEqual(JSON.stringify([]), JSON.stringify(await readdir(folders.profile)), "The call opened the profile or took its lock.");
    Assert.areEqual(JSON.stringify([]), JSON.stringify(await readdir(folders.home)), "The call wrote into its home folder.");
  }

  private static async withFoldersAsync(run: (folders: CallFolders) => Promise<void>): Promise<void> {
    const folders = new CallFolders(await FolderCreation.createTemporaryAsync("desktop-main-"));
    try {
      await mkdir(folders.profile);
      await mkdir(folders.home);
      await run(folders);
    }
    finally {
      await rm(folders.root, { recursive: true, force: true });
    }
  }
}
