/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { setImmediate } from "node:timers/promises";

import type { JsonValue } from "@noldova/context.json";
import { Failure, FailureCode, KeptRuntime, RunningWork, StopPolicy, StopRequest } from "@noldova/desktop.protocol";

import { MethodFailureException } from "../../exceptions/method-failure.exception.js";
import type { IMethodHandler } from "../../interfaces/i-method-handler.js";
import type { RequestContext } from "../../models/request-context.js";
import { Resources } from "../../resources.js";
import type { WorkTracker } from "../work/work-tracker.js";

export class StopMethod implements IMethodHandler {
  private readonly work: WorkTracker;
  private readonly connectedAsync: () => Promise<void>;
  private readonly countOthers: (context: RequestContext) => number;
  private readonly accept: (context: RequestContext, request: StopRequest) => void;
  private readonly stop: (reason: string) => void;

  public constructor(work: WorkTracker, connectedAsync: () => Promise<void>, countOthers: (context: RequestContext) => number,
    accept: (context: RequestContext, request: StopRequest) => void, stop: (reason: string) => void) {
    this.work = work;
    this.connectedAsync = connectedAsync;
    this.countOthers = countOthers;
    this.accept = accept;
    this.stop = stop;
  }

  public async handleAsync(context: RequestContext): Promise<JsonValue> {
    const request = StopRequest.fromJson(context.payload);
    if (request.keepsWhileShared)
      await this.connectedAsync();
    await setImmediate();
    if (context.signal.aborted)
      throw new MethodFailureException(new Failure(FailureCode.Cancelled, Resources.cancelled));
    if (request.keepsWhileShared) {
      const others = this.countOthers(context);
      if (others > 0) {
        this.accept(context, request);
        return new KeptRuntime(others).toJson();
      }
    }
    if (request.policy === StopPolicy.IfIdle && !this.work.isEmpty)
      throw new MethodFailureException(new Failure(FailureCode.Conflict, Resources.workInProgress, new RunningWork(this.work.descriptions).toJson()));

    this.accept(context, request);
    this.work.cancelAll();
    this.stop(Resources.stoppedByRequest);
    return null;
  }
}
