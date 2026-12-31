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

import { QuitDialogComponent } from "../components/quit-dialog/quit-dialog.component.js";
import { QuitChoice } from "../enums/quit-choice.js";
import type { QuitQuestion } from "../models/quit-question.js";
import { InputHoldService } from "./input-hold.service.js";
import { PreloadBridgeService } from "./preload-bridge.service.js";
import { UnsavedTextsService } from "./unsaved-texts.service.js";
import { Resources } from "../../resources.js";

@Injectable({ providedIn: "root" })
export class QuitService {
  private readonly bridge: PreloadBridgeService = inject(PreloadBridgeService);
  private readonly dialogs: DialogService = inject(DialogService);
  private readonly hold: InputHoldService = inject(InputHoldService);
  private readonly unsaved: UnsavedTextsService = inject(UnsavedTextsService);
  private readonly questionValue: WritableSignal<QuitQuestion | null> = signal(null);
  private dialog: DialogRef<unknown, QuitDialogComponent> | null = null;
  private focused: string = String.empty;

  public readonly question: Signal<QuitQuestion | null> = this.questionValue.asReadonly();

  public listen(): () => void {
    return this.bridge.onQuitQuestion(t => this.show(t));
  }

  public answer(choice: QuitChoice): void {
    void this.answerAsync(choice);
  }

  private async answerAsync(choice: QuitChoice): Promise<void> {
    const hasSeenLoss = this.question()?.notice?.losesText === true;
    if (choice === QuitChoice.QuitNow)
      await this.unsaved.settleAsync();
    await this.bridge.answerQuitAsync(choice, hasSeenLoss);
  }

  private show(question: QuitQuestion | null): void {
    this.questionValue.set(question);
    if (Object.isNull(question)) {
      this.dialog?.close();
      this.dialog = null;
      this.hold.setAsking(false);
    }
    else {
      this.hold.setAsking(true);
      const focused = this.focused;
      this.focused = QuitService.focusOf(question);
      if (Object.isNull(this.dialog)) {
        this.dialog = this.dialogs.open(QuitDialogComponent, this.focused);
        this.bridge.notifyQuitShown();
      }
      else if (this.focused !== focused)
        this.dialog.overlayRef.overlayElement.querySelector<HTMLElement>(this.focused)?.focus();
    }
  }

  private static focusOf(question: QuitQuestion): string {
    if (Object.isNull(question.notice))
      return Resources.waitFocusSelector;
    return question.notice.losesText ? Resources.quitCancelFocusSelector : Resources.quitNowFocusSelector;
  }
}
