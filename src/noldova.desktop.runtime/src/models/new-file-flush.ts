/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class NewFileFlush {
  public readonly file: string;
  public readonly isNew: boolean;
  public isFileFlushed: boolean = false;

  public constructor(file: string, isNew: boolean) {
    this.file = file;
    this.isNew = isNew;
  }
}
