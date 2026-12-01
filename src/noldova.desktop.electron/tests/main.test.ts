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

class CommandLineCall {
  public static readonly HOME: string = "home";
  private static readonly LIMIT: number = 60_000;

  public readonly code: unknown;
  public readonly errors: string;

  private constructor(code: unknown, errors: string) {
    this.code = code;
    this.errors = errors;
  }

  public static async runAsync(main: string, profile: string, commandLine: readonly string[]): Promise<CommandLineCall> {
    const started = ElectronMainFixture.startFile(main, ["--no-sandbox", "--command-line", ...commandLine],
      { ...process.env, HOME: path.join(path.dirname(profile), CommandLineCall.HOME), XDG_CONFIG_HOME: profile, APPDATA: profile, LOCALAPPDATA: profile });
    const timer = setTimeout(() => started.process.kill("SIGKILL"), CommandLineCall.LIMIT);
    const code = await started.exited;
    clearTimeout(timer);
    if (Object.isNumber(code))
      await started.ended;
    return new CommandLineCall(code, started.text.errors);
  }
}

@TestClass
export class MainTests {
  private static readonly PACKAGE: string = path.dirname(path.dirname(fileURLToPath(import.meta.resolve("@noldova/desktop.electron"))));

  @TestMethod
  public async endsACallWhosePackagesCannotLoadWithOneAndLeavesNoProcessAndNoProfileAsync(): Promise<void> {
    await MainTests.withFoldersAsync(async (folder, profile) => {
      const copy = path.join(folder, "app", "node_modules", "@noldova", "desktop.electron");
      await cp(await realpath(MainTests.PACKAGE), copy, { recursive: true });

      const call = await CommandLineCall.runAsync(path.join(copy, "main.js"), profile, ["status", "--json"]);

      Assert.areEqual(1, call.code, call.errors);
      Assert.isTrue(call.errors.startsWith("The command line could not load: "), call.errors);
      Assert.areEqual(JSON.stringify([]), JSON.stringify(await readdir(profile)));
    });
  }

  @TestMethod
  public async relaysACallWithNoAppRunningToItsExitCodeAndLeavesNoProcessAndNoProfileAsync(): Promise<void> {
    await MainTests.withFoldersAsync(async (folder, profile) => {
      const data = path.join(folder, "data");

      const call = await CommandLineCall.runAsync(path.join(MainTests.PACKAGE, "main.js"), profile, ["status", "--json", "--data-dir", data]);

      Assert.areEqual(3, call.code, call.errors);
      Assert.areEqual(JSON.stringify([]), JSON.stringify(await readdir(profile)));
    });
  }

  private static async withFoldersAsync(run: (folder: string, profile: string) => Promise<void>): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-main-");
    try {
      const profile = path.join(folder, "profile");
      await mkdir(profile);
      await mkdir(path.join(folder, CommandLineCall.HOME));
      await run(folder, profile);
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }
}
