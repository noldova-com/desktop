/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IFolderHandle } from "../../src/interfaces/i-folder-handle.js";

export class FolderHandleFixture implements IFolderHandle {
  public static readonly USER: number = 501;

  private readonly refused: number | null;
  private readonly kept: number | null;

  public readonly steps: string[] = [];
  public mode: number;
  public user: number = FolderHandleFixture.USER;
  public syncFailure: Error | null = null;

  public constructor(mode: number, refused: number | null = null, kept: number | null = null) {
    this.mode = mode;
    this.refused = refused;
    this.kept = kept;
  }

  public chmod(mode: number): Promise<void> {
    this.steps.push(mode.toString(8));
    if (mode === this.refused)
      return Promise.reject(new Error(`EPERM: ${mode.toString(8)}`));
    this.mode = this.kept ?? mode;
    return Promise.resolve();
  }

  public stat(): Promise<{ readonly mode: number; readonly uid: number }> {
    return Promise.resolve({ mode: 0o40000 | this.mode, uid: this.user });
  }

  public sync(): Promise<void> {
    this.steps.push("sync");
    return Object.isNull(this.syncFailure) ? Promise.resolve() : Promise.reject(this.syncFailure);
  }

  public close(): Promise<void> {
    this.steps.push("close");
    return Promise.resolve();
  }
}
