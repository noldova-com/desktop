/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonValue } from "@noldova/context.json";
import { Failure, FailureCode, ShellClients, WindowKeyList } from "@noldova/desktop.protocol";

import { MethodFailureException } from "../../exceptions/method-failure.exception.js";
import type { IMethodHandler } from "../../interfaces/i-method-handler.js";
import type { RequestContext } from "../../models/request-context.js";
import { Resources } from "../../resources.js";
import type { WindowKeys } from "./window-keys.js";

export class WindowKeysMethod implements IMethodHandler {
  private readonly keys: WindowKeys;

  public constructor(keys: WindowKeys) {
    this.keys = keys;
  }

  public handleAsync(context: RequestContext): Promise<JsonValue> {
    if (context.client !== ShellClients.mainProcess || !Object.isNull(context.window))
      return Promise.reject(new MethodFailureException(new Failure(FailureCode.Unauthorized, Resources.windowKeysNotFromMainProcess)));
    this.keys.receive(context.connection, WindowKeyList.fromJson(context.payload).keys);
    return Promise.resolve(null);
  }
}
