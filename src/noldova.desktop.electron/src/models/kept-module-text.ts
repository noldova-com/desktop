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
  public readonly windowKey: string;

  public constructor(moduleId: string, text: KeptText, windowKey: string) {
    this.moduleId = moduleId;
    this.text = text;
    this.windowKey = windowKey;
  }

  public static fromJson(value: unknown): KeptModuleText {
    return KeptModuleText.fromPage(value, JsonReader.fromValue(value).readString(Resources.windowField));
  }

  public static fromPage(value: unknown, windowKey: string): KeptModuleText {
    const reader = JsonReader.fromValue(value);
    return new KeptModuleText(reader.readString(Resources.moduleField), KeptText.fromJson(reader.toJson()[Resources.textField]), windowKey);
  }

  public isFor(moduleId: string, key: string): boolean {
    return this.moduleId === moduleId && this.text.key === key;
  }

  public toJson(): JsonObject {
    return { [Resources.moduleField]: this.moduleId, [Resources.windowField]: this.windowKey, [Resources.textField]: this.text.toJson() };
  }
}
