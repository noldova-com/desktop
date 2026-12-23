/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonValue } from "@noldova/context.json";
import { Failure, FailureCode, SettingValue } from "@noldova/desktop.protocol";

import { MethodFailureException } from "../../exceptions/method-failure.exception.js";
import type { IMethodHandler } from "../../interfaces/i-method-handler.js";
import type { RequestContext } from "../../models/request-context.js";
import { Resources } from "../../resources.js";
import type { SettingsService } from "./settings.service.js";

export class SettingWriteMethod implements IMethodHandler {
  private readonly settings: SettingsService;

  public constructor(settings: SettingsService) {
    this.settings = settings;
  }

  public async handleAsync(context: RequestContext): Promise<JsonValue> {
    const write = SettingValue.fromJson(context.payload);
    const failure = await this.settings.write(write);
    if (!Object.isNull(failure))
      throw new MethodFailureException(new Failure(FailureCode.Internal, Resources.formatSettingNotSaved(write.key.name.text, failure)));
    return null;
  }
}
