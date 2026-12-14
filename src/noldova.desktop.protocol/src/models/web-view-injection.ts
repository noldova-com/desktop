/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { JsonReader, type JsonObject } from "@noldova/context.json";

import { Resources } from "../resources.js";
import { WireContract } from "../services/wire-contract.js";

export class WebViewInjection {
  private static readonly FIELDS: readonly string[] = [Resources.stylesField, Resources.scriptField];

  public readonly styles: string | null;
  public readonly script: string | null;

  public constructor(styles: string | null, script: string | null = null) {
    if (!Object.isNull(styles) && styles.length > Resources.webViewInjectionLimit)
      throw new ArgumentException(Resources.webViewInjectionTooLong, Resources.stylesField);
    if (!Object.isNull(script) && script.length > Resources.webViewInjectionLimit)
      throw new ArgumentException(Resources.webViewInjectionTooLong, Resources.scriptField);

    this.styles = styles;
    this.script = script;
  }

  public static fromJson(value: unknown, path?: string): WebViewInjection {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, WebViewInjection.FIELDS);
    return WireContract.create(reader, () => new WebViewInjection(
      reader.hasField(Resources.stylesField) ? reader.readString(Resources.stylesField) : null,
      reader.hasField(Resources.scriptField) ? reader.readString(Resources.scriptField) : null));
  }

  public toJson(): JsonObject {
    return {
      ...Object.isNull(this.styles) ? {} : { [Resources.stylesField]: this.styles },
      ...Object.isNull(this.script) ? {} : { [Resources.scriptField]: this.script }
    };
  }
}
