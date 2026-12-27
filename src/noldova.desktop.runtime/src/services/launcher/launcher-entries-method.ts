/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { JsonValue } from "@noldova/context.json";

import type { IMethodHandler } from "../../interfaces/i-method-handler.js";
import type { RequestContext } from "../../models/request-context.js";
import type { LauncherEntries } from "./launcher-entries.js";

export class LauncherEntriesMethod implements IMethodHandler {
  private readonly entries: LauncherEntries;

  public constructor(entries: LauncherEntries) {
    this.entries = entries;
  }

  public handleAsync(_context: RequestContext): Promise<JsonValue> {
    return Promise.resolve(this.entries.report.toJson());
  }
}
