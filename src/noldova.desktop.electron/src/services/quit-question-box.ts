/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { MessageBoxOptions } from "electron";

import "@noldova/context.core";

import { QuitChoice } from "../enums/quit-choice.js";
import type { IDialogHost } from "../interfaces/i-dialog-host.js";
import type { IMainProcessLog } from "../interfaces/i-main-process-log.js";
import type { QuitQuestion } from "../models/quit-question.js";
import { Resources } from "../resources.js";
import type { OpenWindow } from "./open-window.js";
import { QuitNoticeBox } from "./quit-notice-box.js";

export class QuitQuestionBox {
  private readonly open: OpenWindow;
  private readonly dialog: Pick<IDialogHost, "showMessageBox">;
  private readonly log: IMainProcessLog;
  private readonly answer: (choice: QuitChoice, number: number) => void;
  private readonly limit: number;
  private readonly noticeLimit: number;
  private question: QuitQuestion | null = null;
  private isShownByPage: boolean = false;
  private timer: NodeJS.Timeout | undefined;
  private box: AbortController | undefined;

  public constructor(open: OpenWindow, dialog: Pick<IDialogHost, "showMessageBox">, log: IMainProcessLog, answer: (choice: QuitChoice, number: number) => void,
    limit: number, noticeLimit: number) {
    this.open = open;
    this.dialog = dialog;
    this.log = log;
    this.answer = answer;
    this.limit = limit;
    this.noticeLimit = noticeLimit;
    this.timer = undefined;
    this.box = undefined;
    open.followQuestion(t => this.follow(t), () => this.leaveToPage(), () => this.takeFromPage());
  }

  private get isNotice(): boolean {
    return !Object.isNullOrUndefined(this.question?.notice);
  }

  private follow(question: QuitQuestion | null): void {
    const isFirst = Object.isNull(this.question);
    this.question = question;
    if (Object.isNull(question)) {
      this.isShownByPage = false;
      this.close();
    }
    else if (isFirst)
      this.waitForPage();
    else if (!this.isShownByPage && Object.isUndefined(this.timer) && (this.isNotice || Object.isUndefined(this.box)))
      void this.askAsync(question);
  }

  private leaveToPage(): void {
    if (Object.isNull(this.question))
      return;
    this.isShownByPage = true;
    this.close();
  }

  private takeFromPage(): void {
    if (!this.isShownByPage)
      return;
    this.isShownByPage = false;
    this.waitForPage();
  }

  private waitForPage(): void {
    this.timer = setTimeout(() => this.takeOver(), this.isNotice ? this.noticeLimit : this.limit).unref();
  }

  private takeOver(): void {
    this.timer = undefined;
    this.log.write(this.isNotice ? Resources.quitNoticeHidden : Resources.quitQuestionHidden);
    if (!Object.isNull(this.question))
      void this.askAsync(this.question);
  }

  private async askAsync(question: QuitQuestion): Promise<void> {
    const box = new AbortController();
    this.box?.abort();
    this.box = box;
    if (!Object.isNull(question.notice)) {
      const choice = await new QuitNoticeBox(this.dialog).askAsync(this.open.window.id, question.notice, box.signal);
      this.take(box, choice, question.number);
      return;
    }
    const choices: readonly Exclude<QuitChoice, QuitChoice.QuitNow>[] = question.isWaiting ? [QuitChoice.Cancel, QuitChoice.Stop] : [QuitChoice.Wait, QuitChoice.Stop, QuitChoice.Cancel];
    const cancelId = choices.indexOf(QuitChoice.Cancel);
    const options: MessageBoxOptions = {
      type: Resources.warningBoxType,
      message: question.isWaiting ? Resources.quitWaitingTitle : Resources.quitTitle,
      detail: Resources.formatQuitDetail(question.descriptions, question.isWaiting, question.isUpdate),
      buttons: choices.map(t => Resources.formatQuitChoice(t, question.isUpdate)),
      defaultId: 0,
      cancelId,
      noLink: true,
      signal: box.signal
    };
    const { response } = await this.dialog.showMessageBox(this.open.window.id, options);
    this.take(box, choices[response] ?? QuitChoice.Cancel, question.number);
  }

  private take(box: AbortController, choice: QuitChoice, number: number): void {
    if (box.signal.aborted)
      return;
    this.box = undefined;
    this.answer(choice, number);
  }

  private close(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.box?.abort();
    this.box = undefined;
  }
}
