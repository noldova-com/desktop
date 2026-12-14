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
import type { WebViewVerdicts } from "./web-view-verdicts.js";

export class WebViewFilterAnswerMethod implements IMethodHandler {
  private readonly verdicts: WebViewVerdicts;

  public constructor(verdicts: WebViewVerdicts) {
    this.verdicts = verdicts;
  }

  public handleAsync(context: RequestContext): Promise<JsonValue> {
    return this.verdicts.takeAsync(context.connection, context.payload);
  }
}
