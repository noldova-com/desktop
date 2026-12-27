/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type JsonObject, JsonReader } from "@noldova/context.json";

import { Resources } from "../resources.js";

export class WebViewScrollAnchor {
  public readonly tag: string;
  public readonly check: number;
  public readonly top: number;

  public constructor(tag: string, check: number, top: number) {
    this.tag = tag;
    this.check = check;
    this.top = top;
  }

  public static read(reader: JsonReader): WebViewScrollAnchor {
    return new WebViewScrollAnchor(reader.readString(Resources.anchorTagField), reader.readInteger(Resources.checkField), reader.readNumber(Resources.anchorTopField));
  }

  public toJson(): JsonObject {
    return { [Resources.anchorTagField]: this.tag, [Resources.checkField]: this.check, [Resources.anchorTopField]: this.top };
  }
}
