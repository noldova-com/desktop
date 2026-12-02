/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class ModuleFolder {
  public readonly folder: string;
  public readonly isFixture: boolean;

  public constructor(folder: string, isFixture: boolean) {
    this.folder = folder;
    this.isFixture = isFixture;
  }
}
