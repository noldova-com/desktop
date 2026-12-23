/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonValue } from "@noldova/context.json";
import { Failure, FailureCode, RestoreDatabaseRequest, RunningWork, ShellClients, StopPolicy } from "@noldova/desktop.protocol";

import { MethodFailureException } from "../../exceptions/method-failure.exception.js";
import type { IMethodHandler } from "../../interfaces/i-method-handler.js";
import type { RequestContext } from "../../models/request-context.js";
import { Resources } from "../../resources.js";
import type { WorkTracker } from "../work/work-tracker.js";

export class RestoreDatabaseMethod implements IMethodHandler {
  private readonly work: WorkTracker;
  private readonly prepareAsync: (moduleId: string, madeAt: Date) => Promise<boolean>;
  private readonly stop: (reason: string) => void;

  public constructor(work: WorkTracker, prepareAsync: (moduleId: string, madeAt: Date) => Promise<boolean>, stop: (reason: string) => void) {
    this.work = work;
    this.prepareAsync = prepareAsync;
    this.stop = stop;
  }

  public async handleAsync(context: RequestContext): Promise<JsonValue> {
    if (context.client !== ShellClients.mainProcess || Object.isNull(context.window))
      throw new MethodFailureException(new Failure(FailureCode.Unauthorized, Resources.restoreNotFromWindow));
    const request = RestoreDatabaseRequest.fromJson(context.payload);
    if (request.policy === StopPolicy.IfIdle && !this.work.isEmpty)
      throw new MethodFailureException(new Failure(FailureCode.Conflict, Resources.workInProgress, new RunningWork(this.work.descriptions).toJson()));
    if (!await this.prepareAsync(request.module, new Date(request.backupMadeAt)))
      throw new MethodFailureException(new Failure(FailureCode.NotFound, Resources.nothingToRestore));

    this.work.cancelAll();
    setImmediate(() => this.stop(Resources.stoppedByRestore));
    return null;
  }
}
