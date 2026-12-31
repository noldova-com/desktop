/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonValue } from "@noldova/context.json";
import { Failure, FailureCode, MicrophoneEvent, ShellClients } from "@noldova/desktop.protocol";

import { MethodFailureException } from "../../exceptions/method-failure.exception.js";
import type { IMethodHandler } from "../../interfaces/i-method-handler.js";
import type { RequestContext } from "../../models/request-context.js";
import { Resources } from "../../resources.js";
import type { MicrophoneCenter } from "./microphone-center.js";

export class MicrophoneMethod implements IMethodHandler {
  private readonly center: MicrophoneCenter;

  public constructor(center: MicrophoneCenter) {
    this.center = center;
  }

  public handleAsync(context: RequestContext): Promise<JsonValue> {
    if (context.client !== ShellClients.mainProcess || !Object.isNull(context.window))
      return Promise.reject(new MethodFailureException(new Failure(FailureCode.Unauthorized, Resources.microphoneNotFromMainProcess)));
    return Promise.resolve(this.center.hear(context.connection, MicrophoneEvent.fromJson(context.payload)));
  }
}
