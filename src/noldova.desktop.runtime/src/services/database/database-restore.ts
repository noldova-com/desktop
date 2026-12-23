/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Writable } from "node:stream";

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";

import { RestoreUnfinishedException } from "../../exceptions/restore-unfinished.exception.js";
import type { IRestoreDrive } from "../../interfaces/i-restore-drive.js";
import type { IRestoreSource } from "../../interfaces/i-restore-source.js";
import { RestoreOutcome } from "../../models/restore-outcome.js";
import { Resources } from "../../resources.js";
import { RestoreDrive } from "./restore-drive.js";
import { RestoreRequest } from "./restore-request.js";
import { RestoreSteps } from "./restore-steps.js";

export class DatabaseRestore {
  private readonly file: string;
  private readonly source: IRestoreSource;
  private readonly signal: AbortSignal;
  private readonly diagnostics: Writable;
  private readonly drive: IRestoreDrive;
  private steps: RestoreSteps | null = null;

  public constructor(file: string, source: IRestoreSource, signal: AbortSignal, diagnostics: Writable, drive: IRestoreDrive = new RestoreDrive()) {
    this.file = file;
    this.source = source;
    this.signal = signal;
    this.diagnostics = diagnostics;
    this.drive = drive;
  }

  public async runAsync(): Promise<RestoreOutcome> {
    const request = await RestoreRequest.readAsync(this.file, this.drive);
    if (Object.isNull(request))
      return new RestoreOutcome(null, []);
    const steps = new RestoreSteps(this.file, request, this.source, this.signal, this.diagnostics, this.drive);
    try {
      const outcome = await steps.runAsync();
      this.steps = steps;
      return outcome;
    }
    catch (error) {
      throw this.close(error);
    }
  }

  public async finishAsync(): Promise<void> {
    try {
      await this.steps?.finishAsync();
    }
    catch (error) {
      throw this.close(error);
    }
  }

  private close(error: unknown): RestoreUnfinishedException {
    this.diagnostics.write(Resources.formatRestoreNotFinished(this.file, String(error instanceof RestoreUnfinishedException ? error.cause : error)));
    return new RestoreUnfinishedException(this.file, new ExceptionOptions(error));
  }
}
