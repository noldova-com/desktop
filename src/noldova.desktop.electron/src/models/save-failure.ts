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
  public readonly drafts: readonly string[];

  public constructor(title: string, text: string, isKept: boolean = false, isSaving: boolean = false, drafts: readonly string[] = []) {
    this.title = title;
    this.text = text;
    this.isKept = isKept;
    this.isSaving = isSaving;
    this.drafts = drafts;
  }

  public static listFrom(value: unknown, limit: number = Resources.saveFailureLimit): readonly SaveFailure[] {
    if (!Array.isArray(value))
      return [];
    const listed: readonly unknown[] = value;
    try {
      return listed.slice(0, limit).map(t => {
        const json = JsonReader.fromValue(t);
        return new SaveFailure(SaveFailure.cut(json.readString(Resources.titleField)), SaveFailure.cut(json.readString(Resources.textField)), json.readBoolean(Resources.isKeptField),
          json.hasField(Resources.isSavingField) && json.readBoolean(Resources.isSavingField), SaveFailure.listDrafts(json.toJson()[Resources.draftsField]));
      });
    }
    catch {
      return [];
    }
  }

  private static listDrafts(value: unknown): readonly string[] {
    return Array.isArray(value) ? value.map(t => String(t)) : [];
  }

  private static cut(text: string): string {
    return text.slice(0, Resources.saveFailureTextLimit);
  }
}
