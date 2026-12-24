/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";

import { RestoreDrive } from "../../src/services/database/restore-drive.js";

export class SteppingRestoreDriveFixture extends RestoreDrive {
  public readonly steps: string[] = [];

  private readonly beforeAsync: (step: number, name: string) => Promise<void>;

  public constructor(beforeAsync: (step: number, name: string) => Promise<void> = () => Promise.resolve()) {
    super();

    this.beforeAsync = beforeAsync;
  }

  public override async replaceAsync(file: string, text: string): Promise<void> {
    await this.takeStepAsync("write", file);
    await super.replaceAsync(file, text);
  }

  public override async createAsync(file: string): Promise<string> {
    await this.takeStepAsync("create", file);
    return super.createAsync(file);
  }

  public override async linkAsync(from: string, to: string): Promise<void> {
    await this.takeStepAsync("link", from);
    await super.linkAsync(from, to);
  }

  public override async removeAsync(file: string, print: string, confirmAsync?: () => Promise<void>): Promise<void> {
    await this.takeStepAsync("remove", file);
    await super.removeAsync(file, print, confirmAsync);
  }

  public override async createFolderAsync(folder: string): Promise<boolean> {
    await this.takeStepAsync("create", folder);
    return super.createFolderAsync(folder);
  }

  public override async removeEmptyFolderAsync(folder: string): Promise<void> {
    await this.takeStepAsync("tidy", folder);
    await super.removeEmptyFolderAsync(folder);
  }

  public override async flushFolderAsync(folder: string): Promise<void> {
    await this.takeStepAsync("flush", folder);
    await super.flushFolderAsync(folder);
  }

  private async takeStepAsync(kind: string, file: string): Promise<void> {
    const name = `${kind} ${path.basename(file)}`;
    this.steps.push(name);
    await this.beforeAsync(this.steps.length, name);
  }
}
