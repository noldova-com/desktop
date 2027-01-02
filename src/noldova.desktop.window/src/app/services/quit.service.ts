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
  private numberValue: number = 0;

  public readonly question: Signal<QuitQuestion | null> = this.questionValue.asReadonly();

  public get number(): number {
    return this.numberValue;
  }

  public listen(): () => void {
    return this.bridge.onQuitQuestion(t => this.show(t));
  }

  public answer(choice: QuitChoice, number: number): void {
    void this.answerAsync(choice, number);
  }

  private async answerAsync(choice: QuitChoice, number: number): Promise<void> {
    if (choice === QuitChoice.QuitNow)
      await this.unsaved.settleAsync();
    await this.bridge.answerQuitAsync(choice, number);
  }

  private show(question: QuitQuestion | null): void {
    const isShown = !Object.isNull(this.dialog);
    const focused = Object.isNull(question) ? String.empty : QuitService.focusOf(question);
    if (this.question()?.number !== question?.number || this.focused !== focused) {
      this.dialog?.close();
      this.dialog = null;
    }
    this.focused = focused;
    this.questionValue.set(question);
    this.hold.setAsking(this, !Object.isNull(question));
    if (Object.isNull(question) || !Object.isNull(this.dialog))
      return;
    this.numberValue = question.number;
    this.dialog = this.dialogs.open(QuitDialogComponent, focused);
    if (!isShown)
      this.bridge.notifyQuitShown();
  }

  private static focusOf(question: QuitQuestion): string {
    if (Object.isNull(question.notice))
      return Resources.waitFocusSelector;
    return question.notice.losesText ? Resources.quitCancelFocusSelector : Resources.quitNowFocusSelector;
  }
}
