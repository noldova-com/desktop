/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class ManifestFile {
  public readonly path: string;
  public readonly contents: Readonly<Record<string, unknown>>;

  public constructor(path: string, contents: Readonly<Record<string, unknown>>) {
    this.path = path;
    this.contents = contents;
  }
}
