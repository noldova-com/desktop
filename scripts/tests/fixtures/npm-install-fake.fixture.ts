/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { FolderCreation } from "../../../src/noldova.desktop.build/src/services/files/folder-creation.ts";
import type { NpmFakeRun } from "./npm-fake-run.fixture.ts";
import { StepCommandsFixture } from "./step-commands.fixture.ts";

export class NpmInstallFakeFixture implements AsyncDisposable {
  private static readonly LOGS: string = "npm-ci-logs";
  private static readonly PAUSES: readonly string[] = ["5", "30", "60", "last"];
  private static readonly NPM: readonly string[] = [
    "RUNS=0",
    "npm() {",
    "  if [ \"$1\" != ci ]; then return 0; fi",
    "  printf '%s\\n' \"$*\" >> calls.txt",
    "  RUNS=$((RUNS + 1))",
    "  printf '%s' \"${LOGS[RUNS - 1]}\" > \"$npm_config_logs_dir/run-debug-0.log\"",
    "  return \"${STATUSES[RUNS - 1]}\"",
    "}"
  ];

  public readonly folder: string;
  public readonly bin: string;
  public readonly functions: string;

  private constructor(folder: string) {
    this.folder = folder;
    this.bin = path.join(folder, "bin");
    this.functions = StepCommandsFixture.toShell(path.join(folder, "functions.sh"));
  }

  public static async createAsync(plan: readonly NpmFakeRun[], ending: string, stallSeconds: number): Promise<NpmInstallFakeFixture> {
    const fake = new NpmInstallFakeFixture(await FolderCreation.createTemporaryAsync("npm-install-fake-"));
    for (const pause of NpmInstallFakeFixture.PAUSES)
      await mkdir(path.join(fake.folder, NpmInstallFakeFixture.LOGS, pause), { recursive: true });
    await writeFile(path.join(fake.folder, "calls.txt"), "");
    await writeFile(path.join(fake.folder, "sleeps.txt"), "");
    await writeFile(fake.functions, [
      `PATH=${StepCommandsFixture.quote(StepCommandsFixture.toShell(fake.bin))}`,
      `STATUSES=(${plan.map(t => t.status).join(" ")})`,
      `LOGS=(${plan.map(t => StepCommandsFixture.quote(t.lines.map(u => u + ending).join(""))).join(" ")})`,
      ...NpmInstallFakeFixture.NPM,
      `sleep() { echo "$@" >> sleeps.txt; SECONDS=$((SECONDS + $1 + ${stallSeconds})); }`,
      ""
    ].join("\n"));
    return fake;
  }

  public async readCallsAsync(): Promise<readonly string[]> {
    return (await readFile(path.join(this.folder, "calls.txt"), "utf8")).split("\n").filter(t => t.length > 0);
  }

  public async readSleepsAsync(): Promise<readonly string[]> {
    return (await readFile(path.join(this.folder, "sleeps.txt"), "utf8")).split("\n").filter(t => t.length > 0);
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    await rm(this.folder, { recursive: true, force: true });
  }
}
