/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { JsonException, type JsonValue } from "@noldova/context.json";

import type { IMethodHandler } from "../../interfaces/i-method-handler.js";
import type { RequestContext } from "../../models/request-context.js";
import { Resources } from "../../resources.js";
import type { WebViewVerdicts } from "./web-view-verdicts.js";

export class WebViewFilterRequestsMethod implements IMethodHandler {
  private readonly verdicts: WebViewVerdicts;

  public constructor(verdicts: WebViewVerdicts) {
    this.verdicts = verdicts;
  }

  public async handleAsync(context: RequestContext): Promise<JsonValue> {
    if (!Array.isArray(context.payload))
      throw new JsonException(Resources.webViewRequestsInvalid, Resources.payloadPath);
    return [...await this.verdicts.judgeAsync(context.connection, context.payload)];
  }
}
