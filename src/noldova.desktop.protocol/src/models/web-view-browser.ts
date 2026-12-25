/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentException } from "@noldova/context.exceptions";
import { JsonReader, type JsonObject } from "@noldova/context.json";

import { Resources } from "../resources.js";
import { WireContract } from "../services/wire-contract.js";

export class WebViewBrowser {
  private static readonly FIELDS: readonly string[] = [Resources.nameField, Resources.versionField];

  public readonly name: string;
  public readonly version: string;

  public constructor(name: string, version: string) {
    if (!Resources.browserNamePattern.test(name))
      throw new ArgumentException(Resources.browserNameInvalid, Resources.nameField);
    if (!Resources.browserVersionPattern.test(version))
      throw new ArgumentException(Resources.browserVersionInvalid, Resources.versionField);

    this.name = name;
    this.version = version;
  }

  public static fromJson(value: unknown, path?: string): WebViewBrowser {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, WebViewBrowser.FIELDS);
    return WireContract.create(reader, () => new WebViewBrowser(reader.readString(Resources.nameField), reader.readString(Resources.versionField)));
  }

  public toJson(): JsonObject {
    return { [Resources.nameField]: this.name, [Resources.versionField]: this.version };
  }
}
