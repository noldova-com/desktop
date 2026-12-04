/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class PackageWalkStep {
  public readonly folder: string;
  public readonly isWindowSide: boolean;

  public constructor(folder: string, isWindowSide: boolean) {
    this.folder = folder;
    this.isWindowSide = isWindowSide;
  }
}
