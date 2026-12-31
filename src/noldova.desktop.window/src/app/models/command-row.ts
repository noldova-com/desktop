/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonObject } from "@noldova/context.json";

import type { MenuCheck } from "../enums/menu-check.js";
import { MenuRow } from "./menu-row.js";

export class CommandRow extends MenuRow {
  public readonly identity: string;
  public readonly isSubmenu: false = false;
  public readonly command: string;
  public readonly commandArguments: JsonObject;
  public readonly key: string | null;
  public readonly isEnabled: boolean;
  public readonly check: MenuCheck;
  public readonly isChecked: boolean;
  public readonly owner: string;

  public constructor(command: string, commandArguments: JsonObject, title: string, icon: string | null, key: string | null, isEnabled: boolean, check: MenuCheck, isChecked: boolean,
    count: string | null = null, owner: string = String.empty) {
    super(title, icon, count);

    this.identity = JSON.stringify([command, commandArguments], (_name, value: unknown) => CommandRow.inOrder(value));
    this.command = command;
    this.commandArguments = commandArguments;
    this.key = key;
    this.isEnabled = isEnabled;
    this.check = check;
    this.isChecked = isChecked;
    this.owner = owner;
  }

  private static inOrder(value: unknown): unknown {
    return Object.isPlainObject(value) ? Object.fromEntries(Object.entries(value).sort(([left], [right]) => left < right ? -1 : 1)) : value;
  }
}
