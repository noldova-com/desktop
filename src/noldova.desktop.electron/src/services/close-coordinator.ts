/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";

import "@noldova/context.core";
import { ArgumentOutOfRangeException } from "@noldova/context.exceptions";

import { CloseRequestKind } from "../enums/close-request-kind.js";
import type { KeptModuleText } from "../models/kept-module-text.js";
import { SaveFailure } from "../models/save-failure.js";
import { Resources } from "../resources.js";
import { LastTextQuestion } from "./last-text-question.js";

export class CloseCoordinator {
  private static readonly TEXT_CLEARED: symbol = Symbol();

  private readonly send: (requestId: string, kind: CloseRequestKind) => boolean;
  private readonly timeout: number;
  private readonly last: LastTextQuestion;
  private readonly pending: Map<string, (canClose: boolean) => void> = new Map();
  private readonly timers: Map<string, ReturnType<typeof setTimeout>> = new Map();
  private hasUnsavedTextValue: boolean = false;
  private keptValue: readonly KeptModuleText[] = [];
  private isAllKept: boolean = false;
  private textVersion: number = 0;
  private reports: number = 0;
  private isKeptByTimeoutValue: boolean = false;
  private isAccepted: boolean = false;
  private failuresValue: readonly SaveFailure[] = [];
  private confirmAsync: (signal: AbortSignal) => Promise<boolean> = () => Promise.resolve(false);
  private onReported: () => void = () => undefined;
  private question: AbortController | undefined;
  private decision: Promise<boolean> | undefined;

  public constructor(send: (requestId: string, kind: CloseRequestKind) => boolean, timeout: number) {
    ArgumentOutOfRangeException.throwIfNotPositiveInteger(timeout, Resources.timeoutParameter);

    this.send = send;
    this.timeout = timeout;
    this.last = new LastTextQuestion(t => send(t, CloseRequestKind.Keep));
    this.question = undefined;
    this.decision = undefined;
  }

  public get hasUnsavedText(): boolean {
    return this.hasUnsavedTextValue;
  }

  public get losesText(): boolean {
    return this.hasUnsavedTextValue && !(this.last.isAsked ? this.last.isConfirmed : this.isAllKept);
  }

  public get unacceptedLoss(): number | null {
    return this.losesText && !this.isAccepted ? this.reports : null;
  }

  public get isLastTextSettled(): boolean {
    return this.last.isSettled;
  }

  public get isLastTextDue(): boolean {
    return this.last.isDue;
  }

  public get kept(): readonly KeptModuleText[] {
    return this.keptValue;
  }

  public get isKeptByTimeout(): boolean {
    return this.isKeptByTimeoutValue;
  }

  public get isLeftToPerson(): boolean {
    return !Object.isUndefined(this.question) || this.pending.size > 0 && this.isAccepted || [...this.pending.keys()].some(t => !this.timers.has(t));
  }

  public get failures(): readonly SaveFailure[] {
    return this.failuresValue;
  }

  public onUnsavedTextTimeout(confirmAsync: (signal: AbortSignal) => Promise<boolean>): void {
    this.confirmAsync = confirmAsync;
  }

  public onTextReported(onReported: () => void): void {
    this.onReported = onReported;
  }

  public setUnsavedText(value: unknown): boolean {
    if (!Object.isBoolean(value))
      return false;
    this.report(value, value ? undefined : CloseCoordinator.TEXT_CLEARED);
    return true;
  }

  public startKeeping(): (texts: readonly KeptModuleText[], isComplete: boolean) => void {
    const version = this.textVersion;
    return (texts, isComplete) => {
      if (version !== this.textVersion || !this.hasUnsavedTextValue)
        return;
      this.keptValue = [...texts];
      this.isAllKept = isComplete;
    };
  }

  public forgetKept(moduleId: string, key: string): void {
    this.keptValue = this.keptValue.filter(t => !t.isFor(moduleId, key));
  }

  public requestAsync(kind: CloseRequestKind = CloseRequestKind.Close): Promise<boolean> {
    if (kind !== CloseRequestKind.Save && this.pending.size === 0 && Object.isUndefined(this.question)) {
      this.forgetDecision();
      this.clearKept();
    }
    this.failuresValue = [];
    const requestId = randomUUID();
    return new Promise<boolean>(resolve => {
      const finish = (canClose: boolean | Promise<boolean>): void => {
        this.stopTimer(requestId);
        this.pending.delete(requestId);
        resolve(canClose);
      };
      this.timers.set(requestId, setTimeout(() => finish(this.allowTimeoutAsync()), this.timeout));
      this.pending.set(requestId, finish);
      if (!this.send(requestId, kind))
        finish(true);
    });
  }

  public async askLastTextAsync(limit: number = this.timeout): Promise<void> {
    this.clearKept();
    await this.last.askAsync(limit);
  }

  public forgetLastText(): void {
    this.last.forget();
  }

  public answer(requestId: unknown, isSaved: unknown, failures?: unknown): boolean {
    if (this.last.answer(requestId, isSaved === true)) {
      this.onReported();
      return true;
    }
    const finish = Object.isString(requestId) ? this.pending.get(requestId) : undefined;
    if (Object.isUndefined(finish) || !Object.isBoolean(isSaved))
      return false;
    this.isKeptByTimeoutValue = false;
    this.failuresValue = SaveFailure.listFrom(failures);
    finish(isSaved);
    return true;
  }

  public hold(requestId: unknown): boolean {
    if (!Object.isString(requestId) || !this.timers.has(requestId))
      return false;
    this.stopTimer(requestId);
    return true;
  }

  public release(): void {
    this.report(false);
    for (const finish of [...this.pending.values()])
      finish(true);
  }

  private report(hasUnsavedText: boolean, reason?: symbol): void {
    this.hasUnsavedTextValue = hasUnsavedText;
    this.reports++;
    this.last.noteChange();
    this.clearKept();
    this.forgetDecision();
    this.question?.abort(reason);
    this.onReported();
  }

  private async allowTimeoutAsync(): Promise<boolean> {
    if (!this.losesText)
      return true;
    this.decision ??= this.askAsync();
    const canClose = await this.decision;
    this.isKeptByTimeoutValue = !canClose;
    this.isAccepted = canClose && this.hasUnsavedTextValue;
    return canClose;
  }

  private async askAsync(): Promise<boolean> {
    const question = new AbortController();
    this.question = question;
    const canClose = await this.confirmAsync(question.signal).catch(() => false);
    if (this.question === question)
      this.question = undefined;
    return question.signal.aborted ? question.signal.reason === CloseCoordinator.TEXT_CLEARED && !this.hasUnsavedTextValue : canClose;
  }

  private clearKept(): void {
    this.textVersion++;
    this.keptValue = [];
    this.isAllKept = false;
  }

  private forgetDecision(): void {
    this.decision = undefined;
    this.isAccepted = false;
  }

  private stopTimer(requestId: string): void {
    clearTimeout(this.timers.get(requestId));
    this.timers.delete(requestId);
  }
}
