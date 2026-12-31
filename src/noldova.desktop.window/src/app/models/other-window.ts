/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { JsonReader } from "@noldova/context.json";

import { Resources } from "../../resources.js";

export class OtherWindow {
  public readonly key: string;
  public readonly title: string;

  public constructor(key: string, title: string) {
    this.key = key;
    this.title = title;
  }

  public static listFrom(value: unknown): readonly OtherWindow[] {
    return JsonReader.fromValue({ [Resources.windowsField]: value }).readObjectArray(Resources.windowsField)
      .map(t => new OtherWindow(t.readString(Resources.keyField), t.readString(Resources.titleField)));
  }
}
