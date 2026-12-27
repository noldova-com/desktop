/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type JsonObject, JsonReader } from "@noldova/context.json";
import { KeptText } from "@noldova/desktop.protocol";

import { Resources } from "../resources.js";

export class KeptModuleText {
  public readonly moduleId: string;
  public readonly text: KeptText;

  public constructor(moduleId: string, text: KeptText) {
    this.moduleId = moduleId;
    this.text = text;
  }

  public static fromJson(value: unknown): KeptModuleText {
    const reader = JsonReader.fromValue(value);
    return new KeptModuleText(reader.readString(Resources.moduleField), KeptText.fromJson(reader.toJson()[Resources.textField]));
  }

  public isFor(moduleId: string, key: string): boolean {
    return this.moduleId === moduleId && this.text.key === key;
  }

  public toJson(): JsonObject {
    return { [Resources.moduleField]: this.moduleId, [Resources.textField]: this.text.toJson() };
  }
}
