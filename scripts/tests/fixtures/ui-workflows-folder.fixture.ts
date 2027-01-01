/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { PassThrough } from "node:stream";

import "@noldova/context.core";

import { FolderCreation } from "../../../src/noldova.desktop.build/src/services/files/folder-creation.ts";
import { ProcessTimeoutException } from "../../../src/noldova.desktop.build/src/exceptions/process-timeout.exception.ts";
import { ProcessResult } from "../../../src/noldova.desktop.build/src/models/processes/process-result.ts";
import { ProcessRunner } from "../../../src/noldova.desktop.build/src/services/processes/process-runner.ts";
import { Resources } from "../../resources.ts";
import { UiWorkflows } from "../../ui-workflows.ts";
import type { UiWorkflowBuild } from "../../ui-workflow-build.ts";
import { UiWorkflowsResources } from "../../ui-workflows.resources.ts";
import { PreparedBinaryFixture } from "./prepared-binary.fixture.ts";

export class UiWorkflowsFolderFixture extends ProcessRunner implements AsyncDisposable {
  public readonly root: string;
  public readonly ran: string[] = [];
  public readonly captured: string[] = [];
  public readonly tracked: string[] = [];
  public readonly timeouts: (number | null)[] = [];
  public modules: string | undefined;
  public shortcut: string | null = null;
  public createdTarget: string | null = null;
  public hadShortcutAtLaunch: boolean = false;
  public stalled: UiWorkflowBuild | null = null;
  public readonly binary: PreparedBinaryFixture;
  private readonly output: PassThrough = new PassThrough();

  private constructor(root: string) {
    super();
    this.root = root;
    this.binary = new PreparedBinaryFixture(root, this);
    this.binary.program = path.join(root, "development-app", "Sample App.exe");
  }

  public static async createAsync(): Promise<UiWorkflowsFolderFixture> {
    const fixture = new UiWorkflowsFolderFixture(await FolderCreation.createTemporaryAsync("ui-workflows-"));
    for (const file of [UiWorkflowsResources.declarationsSegments, UiWorkflowsResources.productSegments]) {
      await mkdir(path.dirname(path.join(fixture.root, ...file)), { recursive: true });
      await writeFile(path.join(fixture.root, ...file), "{}");
    }
    return fixture;
  }

  public format(command: string, commandArguments: readonly string[]): string {
    return [path.basename(command), ...commandArguments.map(t => path.isAbsolute(t) ? path.relative(this.root, t).split(path.sep).join(path.posix.sep) : t)].join(" ");
  }

  public async addSpecsAsync(specs: readonly string[]): Promise<void> {
    for (const spec of specs) {
      const file = `${UiWorkflowsResources.specFolder}${spec}`;
      await mkdir(path.dirname(path.join(this.root, file)), { recursive: true });
      await writeFile(path.join(this.root, file), String.empty);
      this.tracked.push(file);
    }
  }

  public async runWorkflowsAsync(commandArguments: readonly string[]): Promise<number> {
    return await new UiWorkflows(this.root, this, this.output, this.binary, { APPDATA: this.root, SystemRoot: "C:\\Windows", PSModulePath: "D:\\Modules" }, "win32").runAsync(commandArguments);
  }

  public readOutput(): string {
    return String(this.output.read(this.output.readableLength));
  }

  public override async captureAsync(command: string, commandArguments: readonly string[], _directory: string, _timeout: number, environment?: NodeJS.ProcessEnv): Promise<ProcessResult> {
    const read = environment?.["NOLDOVA_DESKTOP_SHORTCUT"];
    if (!Object.isUndefined(read)) {
      this.modules = environment?.["PSModulePath"];
      return new ProcessResult(0, await readFile(read, "utf8"), String.empty);
    }
    const link = environment?.["NOLDOVA_DESKTOP_SHORTCUT_REMOVED"];
    if (!Object.isUndefined(link)) {
      const isExpected = await readFile(link, "utf8") === environment?.["NOLDOVA_DESKTOP_SHORTCUT_EXPECTED"];
      if (isExpected)
        await rm(link);
      return new ProcessResult(0, isExpected ? "removed\r\n" : String.empty, String.empty);
    }
    this.captured.push(this.format(command, commandArguments));
    return new ProcessResult(0, commandArguments === Resources.repositoryFilesListArguments ? this.tracked.join(Resources.repositoryFilesEntrySeparator) : String.empty, String.empty);
  }

  public override async runAsync(command: string, commandArguments: readonly string[], _directory: string, _environment?: NodeJS.ProcessEnv,
    _watch?: (text: string) => void, timeout?: number): Promise<number | null> {
    if (!Object.isNull(this.shortcut) && commandArguments.includes(UiWorkflowsResources.testCommand)) {
      this.hadShortcutAtLaunch = existsSync(this.shortcut);
      if (!Object.isNull(this.createdTarget))
        await writeFile(this.shortcut, this.createdTarget, { flag: "wx" });
    }
    this.ran.push(this.format(command, commandArguments));
    this.timeouts.push(timeout ?? null);
    const build = UiWorkflowsResources.builds.find(t => t.buildArguments.join(" ") === commandArguments.slice(2).join(" "));
    if (Object.isUndefined(build))
      return 0;
    if (build === this.stalled)
      throw new ProcessTimeoutException(command, timeout ?? 0);
    await mkdir(path.join(this.root, ...build.output), { recursive: true });
    await writeFile(path.join(this.root, ...build.output, "index.html"), build.output.join("/"));
    return 0;
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    await rm(this.root, { recursive: true, force: true });
  }
}
