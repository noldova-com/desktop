/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import type { JsonValue } from "@noldova/context.json";
import { KeyChord, QualifiedName } from "@noldova/desktop.protocol";

import { Resources } from "../../resources.js";

export class CommandContribution {
  public readonly name: string;
  public readonly title: string;
  public readonly icon: string | null;
  public readonly defaultKey: KeyChord | null;
  public readonly runAsync: (commandArguments: JsonValue) => Promise<JsonValue>;
  public readonly isEnabled: (commandArguments: JsonValue) => boolean;
  public readonly isChecked: ((commandArguments: JsonValue) => boolean) | null;
  public readonly isApplicable: (commandArguments: JsonValue) => boolean;
  public readonly needsArguments: boolean;

  public constructor(
    name: string,
    title: string,
    icon: string | null,
    defaultKey: string | null,
    runAsync: (commandArguments: JsonValue) => Promise<JsonValue>,
    isEnabled: (commandArguments: JsonValue) => boolean = CommandContribution.always,
    isChecked: ((commandArguments: JsonValue) => boolean) | null = null,
    isApplicable: (commandArguments: JsonValue) => boolean = CommandContribution.always,
    needsArguments: boolean = false
  ) {
    ArgumentException.throwIfNullOrWhitespace(title, Resources.titleParameter);
    if (!Object.isNull(icon))
      ArgumentException.throwIfNullOrWhitespace(icon, Resources.iconParameter);

    this.name = QualifiedName.parse(name, Resources.nameParameter).text;
    this.title = title;
    this.icon = icon;
    this.defaultKey = Object.isNull(defaultKey) ? null : KeyChord.parseDefault(defaultKey, Resources.defaultKeyParameter);
    this.runAsync = runAsync;
    this.isEnabled = isEnabled;
    this.isChecked = isChecked;
    this.isApplicable = isApplicable;
    this.needsArguments = needsArguments;
  }

  private static always(): boolean {
    return true;
  }
}
