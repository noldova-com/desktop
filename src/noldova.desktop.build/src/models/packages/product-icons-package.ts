/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class ProductIconsPackage {
  public readonly name: string;
  public readonly app: string;
  public readonly folder: string | null;

  public constructor(name: string, app: string, folder: string | null) {
    this.name = name;
    this.app = app;
    this.folder = folder;
  }
}
