/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { DialogRef } from "@angular/cdk/dialog";
import { ErrorHandler, Injectable, type Signal, type WritableSignal, inject, signal } from "@angular/core";

import "@noldova/context.core";
import { FailureCode, RestoreDatabaseRequest, ShellMethods, WorkToStop } from "@noldova/desktop.protocol";
import { DialogService } from "@noldova/ui.components.angular";

import { RestoreDialogComponent } from "../components/restore-dialog/restore-dialog.component.js";
import { RuntimeRequestException } from "../exceptions/runtime-request.exception.js";
import { RestoreQuestion } from "../models/restore-question.js";
import { Resources } from "../../resources.js";
import { ModuleStatusService } from "./module-status.service.js";
import { PreloadBridgeService } from "./preload-bridge.service.js";

@Injectable({ providedIn: "root" })
export class DatabaseRestoreService {
  private readonly bridge: PreloadBridgeService = inject(PreloadBridgeService);
  private readonly dialogs: DialogService = inject(DialogService);
  private readonly errors: ErrorHandler = inject(ErrorHandler);
  private readonly moduleStatus: ModuleStatusService = inject(ModuleStatusService);
  private readonly questionValue: WritableSignal<RestoreQuestion | null> = signal(null);
  private readonly isAskingValue: WritableSignal<boolean> = signal(false);
  private dialog: DialogRef<unknown, RestoreDialogComponent> | null = null;

  public readonly question: Signal<RestoreQuestion | null> = this.questionValue.asReadonly();
  public readonly isAsking: Signal<boolean> = this.isAskingValue.asReadonly();

  public ask(moduleId: string, backupMadeAt: string): void {
    if (!Object.isNull(this.questionValue()))
      return;
    this.questionValue.set(new RestoreQuestion(moduleId, this.moduleStatus.nameOf(moduleId), backupMadeAt, [], []));
    this.dialog = this.dialogs.open(RestoreDialogComponent, Resources.restoreCancelFocusSelector);
  }

  public cancel(): void {
    if (!this.isAskingValue())
      this.close();
  }

  public async restoreAsync(): Promise<void> {
    const question = this.questionValue();
    if (Object.isNull(question) || this.isAskingValue())
      return;
    this.isAskingValue.set(true);
    try {
      const request = new RestoreDatabaseRequest(question.moduleId, question.backupMadeAt, question.workIds);
      await this.bridge.requestAsync(ShellMethods.restoreDatabase.text, request.toJson());
      this.close();
    }
    catch (error) {
      const work = DatabaseRestoreService.workOf(error);
      if (!Object.isNull(work))
        this.questionValue.set(question.withWork(work));
      else {
        this.close();
        this.errors.handleError(error);
      }
    }
    finally {
      this.isAskingValue.set(false);
    }
  }

  private close(): void {
    this.dialog?.close();
    this.dialog = null;
    this.questionValue.set(null);
  }

  private static workOf(error: unknown): WorkToStop | null {
    return error instanceof RuntimeRequestException && error.code === FailureCode.Conflict && !Object.isUndefined(error.details)
      ? WorkToStop.fromJson(error.details)
      : null;
  }
}
