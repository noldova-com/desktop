/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { RememberedPermission } from "./remembered-permission.js";
import type { RememberedQuestion } from "./remembered-question.js";
import type { ShellChange } from "./shell-change.js";

export class OwedPermission {
  public readonly question: RememberedQuestion;
  public readonly denial: RememberedPermission | null;
  public readonly changes: readonly ShellChange[];
  public saving: Promise<string | null> | null = null;
  public hasFailed: boolean = false;

  public constructor(question: RememberedQuestion, denial: RememberedPermission | null, changes: readonly ShellChange[]) {
    this.question = question;
    this.denial = denial;
    this.changes = changes;
  }
}
