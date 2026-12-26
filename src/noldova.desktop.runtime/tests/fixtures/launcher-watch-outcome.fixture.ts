/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class LauncherWatchOutcomeFixture {
  public readonly gone: number;
  public readonly diagnostics: string;

  public constructor(gone: number, diagnostics: string) {
    this.gone = gone;
    this.diagnostics = diagnostics;
  }

  public toString(): string {
    return `${this.gone}|${this.diagnostics}`;
  }
}
