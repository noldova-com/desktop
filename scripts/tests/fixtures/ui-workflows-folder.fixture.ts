/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { PassThrough } from "node:stream";

import "@noldova/context.core";

import { FolderCreation } from "../../../src/noldova.desktop.build/src/services/files/folder-creation.ts";
import { ProcessResult } from "../../../src/noldova.desktop.build/src/models/processes/process-result.ts";
import { ProcessRunner } from "../../../src/noldova.desktop.build/src/services/processes/process-runner.ts";
import { UiWorkflows } from "../../ui-workflows.ts";
import { UiWorkflowsResources } from "../../ui-workflows.resources.ts";
import { PreparedBinaryFixture } from "./prepared-binary.fixture.ts";

export class UiWorkflowsFolderFixture extends ProcessRunner implements AsyncDisposable {
  public readonly root: string;
  public readonly ran: string[] = [];
  public readonly captured: string[] = [];
  public readonly binary: PreparedBinaryFixture;
  private readonly output: PassThrough = new PassThrough();

  private constructor(root: string) {
    super();
    this.root = root;
    this.binary = new PreparedBinaryFixture(root, this);
  }

  public static async createAsync(): Promise<UiWorkflowsFolderFixture> {
    const fixture = new UiWorkflowsFolderFixture(await FolderCreation.createTemporaryAsync("ui-workflows-"));
    for (const file of [UiWorkflowsResources.declarationsSegments, UiWorkflowsResources.productSegments]) {
      await mkdir(path.dirname(path.join(fixture.root, ...file)), { recursive: true });
      await writeFile(path.join(fixture.root, ...file), "{}");
    }
    for (const build of UiWorkflowsResources.builds) {
      await mkdir(path.join(fixture.root, ...build.output), { recursive: true });
      await writeFile(path.join(fixture.root, ...build.output, "index.html"), build.output.join("/"));
    }
    return fixture;
  }

  public format(command: string, commandArguments: readonly string[]): string {
    return [path.basename(command), ...commandArguments.map(t => path.isAbsolute(t) ? path.relative(this.root, t).split(path.sep).join(path.posix.sep) : t)].join(" ");
  }

  public async runWorkflowsAsync(commandArguments: readonly string[]): Promise<number> {
    return await new UiWorkflows(this.root, this, this.output, this.binary).runAsync(commandArguments);
  }

  public readOutput(): string {
    return String(this.output.read(this.output.readableLength));
  }

  public override captureAsync(command: string, commandArguments: readonly string[]): Promise<ProcessResult> {
    this.captured.push(this.format(command, commandArguments));
    return Promise.resolve(new ProcessResult(0, String.empty, String.empty));
  }

  public override runAsync(command: string, commandArguments: readonly string[]): Promise<number | null> {
    this.ran.push(this.format(command, commandArguments));
    return Promise.resolve(0);
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    await rm(this.root, { recursive: true, force: true });
  }
}
