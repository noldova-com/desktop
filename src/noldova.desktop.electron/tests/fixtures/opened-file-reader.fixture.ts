/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IOpenedFileReader } from "../../src/interfaces/i-opened-file.reader.js";
import type { IOpenedFileStart } from "../../src/interfaces/i-opened-file-start.js";

export class OpenedFileReaderFixture implements IOpenedFileReader {
  public readonly read: string[] = [];
  private readonly start: IOpenedFileStart | null;

  public constructor(start: IOpenedFileStart | null) {
    this.start = start;
  }

  public readAsync(file: string): Promise<IOpenedFileStart> {
    this.read.push(file);
    return Object.isNull(this.start) ? Promise.reject(new Error("The file can't be read.")) : Promise.resolve(this.start);
  }
}
