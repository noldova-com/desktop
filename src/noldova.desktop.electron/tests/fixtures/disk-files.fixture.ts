/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { lstat, realpath, statfs } from "node:fs/promises";

import "@noldova/context.core";
import type { IDiskFiles, IDiskFileStatus, IDiskSpace } from "@noldova/desktop.electron";

export class DiskFilesFixture implements IDiskFiles {
  private readonly statusFailure: Error | null;

  public constructor(statusFailure: Error | null = null) {
    this.statusFailure = statusFailure;
  }

  public lstat(file: string): Promise<IDiskFileStatus> {
    return Object.isNull(this.statusFailure) ? lstat(file) : Promise.reject(this.statusFailure);
  }

  public realpath(file: string): Promise<string> {
    return realpath(file);
  }

  public statfs(folder: string): Promise<IDiskSpace> {
    return statfs(folder);
  }
}
