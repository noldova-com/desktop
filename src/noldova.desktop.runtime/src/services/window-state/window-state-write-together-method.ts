/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonValue } from "@noldova/context.json";
import { Failure, FailureCode, WindowStateWrites } from "@noldova/desktop.protocol";

import type { WindowStateKind } from "../../enums/window-state-kind.js";
import { MethodFailureException } from "../../exceptions/method-failure.exception.js";
import type { IMethodHandler } from "../../interfaces/i-method-handler.js";
import type { RequestContext } from "../../models/request-context.js";
import { Resources } from "../../resources.js";
import type { WindowStateStore } from "./window-state-store.js";

export class WindowStateWriteTogetherMethod implements IMethodHandler {
  private readonly store: WindowStateStore;
  private readonly kind: WindowStateKind;

  public constructor(store: WindowStateStore, kind: WindowStateKind) {
    this.store = store;
    this.kind = kind;
  }

  public async handleAsync(context: RequestContext): Promise<JsonValue> {
    const failure = await this.store.writeTogetherAsync(this.kind, WindowStateWrites.fromJson(context.payload).writes);
    if (!Object.isNull(failure))
      throw new MethodFailureException(new Failure(FailureCode.Internal, Resources.formatWindowStatesNotSaved(failure)));
    return null;
  }
}
