/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { SettingColumns } from "./setting-columns.js";

export class SettingRow {
  public readonly columns: SettingColumns;
  public readonly text: string | null;

  public constructor(columns: SettingColumns, text: string | null) {
    this.columns = columns;
    this.text = text;
  }
}
