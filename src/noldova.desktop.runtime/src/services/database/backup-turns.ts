/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class BackupTurns {
  private last: Promise<void> = Promise.resolve();

  public async takeAsync(actionAsync: () => Promise<void>): Promise<void> {
    const turn = this.last.then(() => actionAsync());
    this.last = turn.catch(() => {});
    await turn;
  }
}
