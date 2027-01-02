/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { DialogRef } from "@angular/cdk/dialog";
import { Injectable, type Signal, type WritableSignal, inject, signal } from "@angular/core";

import "@noldova/context.core";
import { DialogService } from "@noldova/ui.components.angular";

import { ConfirmationDialogComponent } from "../components/confirmation-dialog/confirmation-dialog.component.js";
import type { Confirmation } from "../models/confirmation.js";
import { Resources } from "../../resources.js";

@Injectable({ providedIn: "root" })
export class ConfirmationService {
  private readonly dialogs: DialogService = inject(DialogService);
  private readonly questionValue: WritableSignal<Confirmation | null> = signal(null);
  private dialog: DialogRef<unknown, ConfirmationDialogComponent> | null = null;
  private resolve: ((isConfirmed: boolean) => void) | null = null;

  public readonly question: Signal<Confirmation | null> = this.questionValue.asReadonly();

  public async confirmAsync(question: Confirmation, ending: AbortSignal): Promise<boolean> {
    if (ending.aborted || !Object.isNull(this.questionValue()))
      return false;
    const cancel = (): void => this.answer(false);
    ending.addEventListener(Resources.abortEvent, cancel);
    try {
      return await new Promise<boolean>(resolve => {
        this.resolve = resolve;
        this.questionValue.set(question);
        this.dialog = this.dialogs.open(ConfirmationDialogComponent, Resources.confirmationCancelFocusSelector);
      });
    }
    finally {
      ending.removeEventListener(Resources.abortEvent, cancel);
    }
  }

  public answer(isConfirmed: boolean, question: Confirmation | null = this.questionValue()): void {
    if (question !== this.questionValue())
      return;
    this.dialog?.close();
    this.dialog = null;
    this.questionValue.set(null);
    this.resolve?.(isConfirmed);
    this.resolve = null;
  }
}
