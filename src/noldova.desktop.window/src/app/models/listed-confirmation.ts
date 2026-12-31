/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Confirmation } from "./confirmation.js";
import type { IConfirmationRow } from "../interfaces/i-confirmation-row.js";

export class ListedConfirmation extends Confirmation {
  public readonly rows: readonly IConfirmationRow[];
  public readonly note: string | null;

  public constructor(title: string, text: string, rows: readonly IConfirmationRow[], note: string | null, confirmLabel: string) {
    super(title, text, confirmLabel);

    this.rows = rows;
    this.note = note;
  }
}
