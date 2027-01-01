/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
import "@noldova/context.core";
import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";

import { PreloadBridgeException } from "../exceptions/preload-bridge.exception.js";
import { Resources } from "../../resources.js";
import { SaveFailure } from "./save-failure.js";

export class WindowSaveFailures {
  public readonly key: string;
  public readonly title: string;
  public readonly failures: readonly SaveFailure[];

  public constructor(key: string, title: string, failures: readonly SaveFailure[]) {
    this.key = key;
    this.title = title;
    this.failures = failures;
  }

  public static fromJson(value: unknown): WindowSaveFailures {
    const json = JsonReader.fromValue(value);
    const failures = json.toJson()[Resources.failuresField];
    return new WindowSaveFailures(json.readString(Resources.keyField), json.readString(Resources.titleField), (Array.isArray(failures) ? failures : [null]).map(t => {
      const failure = JsonReader.fromValue(t);
      return new SaveFailure(failure.readString(Resources.titleField), failure.readString(Resources.textField), failure.readBoolean(Resources.isKeptField),
        failure.readBoolean(Resources.isSavingField), WindowSaveFailures.readDrafts(failure.toJson()[Resources.draftsField]));
    }));
  }

  private static readDrafts(value: unknown): readonly string[] {
    const drafts: readonly unknown[] = Array.isArray(value) ? value : [null];
    if (!drafts.every(t => Object.isString(t)))
      throw new PreloadBridgeException();
    return drafts;
  }
}
