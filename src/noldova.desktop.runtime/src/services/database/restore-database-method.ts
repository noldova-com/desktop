/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonValue } from "@noldova/context.json";
import { Failure, FailureCode, RestoreDatabaseRequest, RunningWork, ShellClients } from "@noldova/desktop.protocol";

import { MethodFailureException } from "../../exceptions/method-failure.exception.js";
import type { IMethodHandler } from "../../interfaces/i-method-handler.js";
import type { RequestContext } from "../../models/request-context.js";
import { Resources } from "../../resources.js";
import type { WorkTracker } from "../work/work-tracker.js";

export class RestoreDatabaseMethod implements IMethodHandler {
  private readonly work: WorkTracker;
  private readonly askAsync: (moduleId: string, madeAt: Date, confirm: () => void, accept: () => void) => Promise<boolean>;
  private readonly stop: (reason: string) => void;

  public constructor(
    work: WorkTracker,
    askAsync: (moduleId: string, madeAt: Date, confirm: () => void, accept: () => void) => Promise<boolean>,
    stop: (reason: string) => void) {
    this.work = work;
    this.askAsync = askAsync;
    this.stop = stop;
  }

  public async handleAsync(context: RequestContext): Promise<JsonValue> {
    if (context.client !== ShellClients.mainProcess || Object.isNull(context.window))
      throw new MethodFailureException(new Failure(FailureCode.Unauthorized, Resources.restoreNotFromWindow));
    const request = RestoreDatabaseRequest.fromJson(context.payload);
    this.confirm(request.confirmedWork);
    if (!await this.askAsync(request.module, new Date(request.backupMadeAt), () => this.confirm(request.confirmedWork), () => this.work.close()))
      throw new MethodFailureException(new Failure(FailureCode.NotFound, Resources.nothingToRestore));

    setImmediate(() => this.stop(Resources.stoppedByRestore));
    return null;
  }

  private confirm(confirmedWork: readonly string[]): void {
    const left = [...confirmedWork];
    for (const description of this.work.descriptions) {
      const index = left.indexOf(description);
      if (index < 0)
        throw new MethodFailureException(new Failure(FailureCode.Conflict, Resources.workInProgress, new RunningWork(this.work.descriptions).toJson()));
      left.splice(index, 1);
    }
  }
}
