/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { JsonValue } from "@noldova/context.json";

export class SavedSetting {
  public readonly value: JsonValue;
  public readonly mark: string | null;
  public readonly isSaving: boolean;

  public constructor(value: JsonValue, mark: string | null, isSaving: boolean) {
    this.value = value;
    this.mark = mark;
    this.isSaving = isSaving;
  }
}
