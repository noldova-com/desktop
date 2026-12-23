/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class BackupNeed {
  public readonly file: string;
  public readonly folder: string;
  public readonly bytes: number;

  public constructor(file: string, folder: string, bytes: number = 0) {
    this.file = file;
    this.folder = folder;
    this.bytes = bytes;
  }

  public add(bytes: number): BackupNeed {
    return new BackupNeed(this.file, this.folder, this.bytes + bytes);
  }
}
