/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IFolderProtector } from "@noldova/desktop.runtime";

export class FakeFolderProtector implements IFolderProtector {
  public readonly folders: string[] = [];
  public answer: Promise<void> = Promise.resolve();

  public protectAsync(folder: string): Promise<void> {
    this.folders.push(folder);
    return this.answer;
  }
}
