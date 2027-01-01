/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class TurnOffProblem {
  public readonly text: string;
  public readonly losses: readonly string[];

  public constructor(text: string, losses: readonly string[]) {
    this.text = text;
    this.losses = losses;
  }
}
