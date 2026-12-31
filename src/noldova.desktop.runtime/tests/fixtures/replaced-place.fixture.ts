/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";

import { FilePlace } from "../../src/services/files/file-place.js";

export class ReplacedPlaceFixture implements Disposable {
  private readonly readAsync: typeof FilePlace.readAsync = FilePlace.readAsync;

  public count: number = 0;

  public constructor(isReplaced: (read: number) => boolean) {
    FilePlace.readAsync = file => Promise.resolve(isReplaced(++this.count) ? "another" : path.basename(file));
  }

  public [Symbol.dispose](): void {
    FilePlace.readAsync = this.readAsync;
  }
}
