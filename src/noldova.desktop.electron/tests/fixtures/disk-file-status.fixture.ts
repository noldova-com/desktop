/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IDiskFileStatus } from "@noldova/desktop.electron";

export class DiskFileStatusFixture implements IDiskFileStatus {
  private readonly isOrdinaryFile: boolean;

  public readonly mode: number = 0;
  public readonly size: number;
  public readonly dev: number;

  public constructor(size: number, dev: number, isOrdinaryFile: boolean) {
    this.size = size;
    this.dev = dev;
    this.isOrdinaryFile = isOrdinaryFile;
  }

  public isFile(): boolean {
    return this.isOrdinaryFile;
  }

  public isDirectory(): boolean {
    return !this.isOrdinaryFile;
  }

  public isSymbolicLink(): boolean {
    return false;
  }
}
