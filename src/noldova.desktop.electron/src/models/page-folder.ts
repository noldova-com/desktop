/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class PageFolder {
  public readonly fileCount: number;
  public readonly problem: string | null;

  public constructor(fileCount: number, problem: string | null = null) {
    this.fileCount = fileCount;
    this.problem = problem;
  }
}
