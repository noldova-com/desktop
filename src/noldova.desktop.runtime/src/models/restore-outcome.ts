/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class RestoreOutcome {
  public readonly failure: unknown;
  public readonly foundFolders: readonly string[];

  public constructor(failure: unknown, foundFolders: readonly string[]) {
    this.failure = failure;
    this.foundFolders = [...foundFolders];
  }
}
