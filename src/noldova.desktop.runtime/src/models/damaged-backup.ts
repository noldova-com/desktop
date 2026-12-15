/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class DamagedBackup {
  public readonly owner: string;
  public readonly file: string;
  public readonly checkedFile: string | null;

  public constructor(owner: string, file: string, checkedFile: string | null) {
    this.owner = owner;
    this.file = file;
    this.checkedFile = checkedFile;
  }
}
