/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { IShellHost } from "@noldova/desktop.electron";

export class FakeShellHost implements IShellHost {
  public readonly opened: string[] = [];
  public failure: string = String.empty;
  public readonly links: string[] = [];
  public linkFailure: Error | null = null;
  public readonly shownFiles: string[] = [];
  public readonly trashed: string[] = [];
  public trashFailure: Error | null = null;
  public trashHold: Promise<void> | null = null;

  public openPath(path: string): Promise<string> {
    this.opened.push(path);
    return Promise.resolve(this.failure);
  }

  public openExternal(url: string): Promise<void> {
    this.links.push(url);
    return Object.isNull(this.linkFailure) ? Promise.resolve() : Promise.reject(this.linkFailure);
  }

  public showItemInFolder(fullPath: string): void {
    this.shownFiles.push(fullPath);
  }

  public trashItem(path: string): Promise<void> {
    this.trashed.push(path);
    if (!Object.isNull(this.trashHold))
      return this.trashHold;
    return Object.isNull(this.trashFailure) ? Promise.resolve() : Promise.reject(this.trashFailure);
  }
}
