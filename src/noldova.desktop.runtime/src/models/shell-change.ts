/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { SQLInputValue } from "node:sqlite";

export class ShellChange {
  public readonly statement: string;
  public readonly values: readonly SQLInputValue[];

  public constructor(statement: string, ...values: readonly SQLInputValue[]) {
    this.statement = statement;
    this.values = values;
  }
}
