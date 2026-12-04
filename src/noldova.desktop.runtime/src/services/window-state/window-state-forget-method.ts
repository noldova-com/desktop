/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { JsonValue } from "@noldova/context.json";
import { WindowStateKey } from "@noldova/desktop.protocol";

import type { IMethodHandler } from "../../interfaces/i-method-handler.js";
import type { RequestContext } from "../../models/request-context.js";
import type { WindowStateStore } from "./window-state-store.js";

export class WindowStateForgetMethod implements IMethodHandler {
  private readonly store: WindowStateStore;

  public constructor(store: WindowStateStore) {
    this.store = store;
  }

  public handleAsync(context: RequestContext): Promise<JsonValue> {
    this.store.forget(WindowStateKey.fromJson(context.payload));
    return Promise.resolve(null);
  }
}
