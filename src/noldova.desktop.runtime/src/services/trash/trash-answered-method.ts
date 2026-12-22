/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { JsonValue } from "@noldova/context.json";
import { TrashAnswered } from "@noldova/desktop.protocol";

import type { IMethodHandler } from "../../interfaces/i-method-handler.js";
import type { RequestContext } from "../../models/request-context.js";
import type { TrashCenter } from "./trash-center.js";

export class TrashAnsweredMethod implements IMethodHandler {
  private readonly center: TrashCenter;

  public constructor(center: TrashCenter) {
    this.center = center;
  }

  public handleAsync(context: RequestContext): Promise<JsonValue> {
    this.center.answer(context.connection, TrashAnswered.fromJson(context.payload));
    return Promise.resolve(null);
  }
}
