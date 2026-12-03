/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class CommandRunsFixture {
  public readonly runs: string[] = [];

  public async runAsync(name: string, value: unknown): Promise<null> {
    this.runs.push(`${name} ${JSON.stringify(value)}`);
    return null;
  }
}
