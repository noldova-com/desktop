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
import { CommandRun } from "./command-run.js";

export class WaitingItem {
  public readonly title: string;
  public readonly open: CommandRun;

  public constructor(title: string, open: CommandRun) {
    ArgumentException.throwIfNullOrWhitespace(title, Resources.titleField);

    this.title = title;
    this.open = open;
  }

  public static fromJson(value: unknown, path?: string): WaitingItem {
    const reader = JsonReader.fromValue(value, path);
    const open = reader.readObject(Resources.openField);
    return WireContract.create(reader, () => new WaitingItem(reader.readString(Resources.titleField), CommandRun.fromJson(open.toJson(), open.path)));
  }

  public toJson(): JsonObject {
    return { [Resources.titleField]: this.title, [Resources.openField]: this.open.toJson() };
  }
}
