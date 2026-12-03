/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class ShippedPin {
  public readonly file: string;
  public readonly name: string;
  public readonly version: string;
  public readonly pinFolder: string;
  public readonly section: string;

  public constructor(file: string, name: string, version: string, pinFolder: string, section: string) {
    this.file = file;
    this.name = name;
    this.version = version;
    this.pinFolder = pinFolder;
    this.section = section;
  }
}
