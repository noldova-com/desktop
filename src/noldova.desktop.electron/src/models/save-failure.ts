/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";

import { Resources } from "../resources.js";

export class SaveFailure {
  public readonly title: string;
  public readonly text: string;
  public readonly isKept: boolean;
  public readonly isSaving: boolean;

  public constructor(title: string, text: string, isKept: boolean = false, isSaving: boolean = false) {
    this.title = title;
    this.text = text;
    this.isKept = isKept;
    this.isSaving = isSaving;
  }

  public static listFrom(value: unknown, limit: number = Resources.saveFailureLimit): readonly SaveFailure[] {
    if (!Array.isArray(value))
      return [];
    const listed: readonly unknown[] = value;
    try {
      return listed.slice(0, limit).map(t => {
        const json = JsonReader.fromValue(t);
        return new SaveFailure(SaveFailure.cut(json.readString(Resources.titleField)), SaveFailure.cut(json.readString(Resources.textField)), json.readBoolean(Resources.isKeptField),
          json.hasField(Resources.isSavingField) && json.readBoolean(Resources.isSavingField));
      });
    }
    catch {
      return [];
    }
  }

  private static cut(text: string): string {
    return text.slice(0, Resources.saveFailureTextLimit);
  }
}
