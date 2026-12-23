/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IRestoreSource } from "../../src/interfaces/i-restore-source.js";
import type { MemoryRestoreDriveFixture } from "./memory-restore-drive.fixture.js";

export class MemoryRestoreSourceFixture implements IRestoreSource {
  private readonly drive: MemoryRestoreDriveFixture;
  private readonly isBackupGood: boolean;

  public constructor(drive: MemoryRestoreDriveFixture, isBackupGood: boolean) {
    this.drive = drive;
    this.isBackupGood = isBackupGood;
  }

  public async protectAsync(): Promise<void> {
    await this.drive.flushFolderAsync();
  }

  public async requireSpaceAsync(): Promise<void> {
    await this.drive.flushFolderAsync();
  }

  public async releaseAsync(): Promise<void> {
    this.drive.hasEnded = true;
    await this.drive.flushFolderAsync();
  }

  public async fillAsync(_backup: string, copy: string, origin: string): Promise<void> {
    for (const text of ["half", "copy"]) {
      await this.drive.flushFolderAsync();
      const file = this.drive.find(copy);
      if (file?.origin !== origin)
        throw new Error("The copy is another file.");
      file.text = text;
      file.version++;
    }
    await this.drive.flushFolderAsync();
  }

  public async checkAsync(file: string): Promise<void> {
    await this.drive.flushFolderAsync();
    if (!this.isBackupGood || this.drive.find(file)?.text !== "copy")
      throw new Error("The backup is damaged.");
  }
}
