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

export class CloseCoordinator {
  private static readonly TEXT_CLEARED: symbol = Symbol();

  private readonly send: (requestId: string, kind: CloseRequestKind) => boolean;
  private readonly timeout: number;
  private readonly pending: Map<string, (canClose: boolean) => void> = new Map();
  private readonly timers: Map<string, ReturnType<typeof setTimeout>> = new Map();
  private hasUnsavedTextValue: boolean = false;
  private keptValue: readonly KeptModuleText[] = [];
  private isAllKept: boolean = false;
  private hasNewText: boolean = false;
  private hasOutstandingText: boolean = false;
  private saves: number = 0;
  private keepings: number = 0;
  private unconfirmedKeep: string | null = null;
  private textVersion: number = 0;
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
    this.question = undefined;
    this.decision = undefined;
  }

  public get hasUnsavedText(): boolean {
    return this.hasUnsavedTextValue;
  }

  public get losesText(): boolean {
    return this.hasUnsavedTextValue && (!this.isAllKept || !Object.isNull(this.unconfirmedKeep));
  }

  public get hasTextSinceSave(): boolean {
    return this.hasUnsavedTextValue && this.hasNewText;
  }

  public get losesTextSinceSave(): boolean {
    return (this.hasOutstandingText || !Object.isNull(this.unconfirmedKeep)) && this.losesText && !this.isAccepted;
  }

  public get lossVersion(): number {
    return this.textVersion;
  }

  public get kept(): readonly KeptModuleText[] {
    return Object.isNull(this.unconfirmedKeep) ? this.keptValue : [];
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

  public acceptLoss(): void {
    this.isAccepted = this.losesText;
  }

  public startKeeping(): (texts: readonly KeptModuleText[], isComplete: boolean, hasFailed?: boolean) => void {
    const version = this.textVersion;
    const keeping = ++this.keepings;
    this.isAllKept = false;
    return (texts, isComplete, hasFailed = false) => {
      if (version !== this.textVersion || keeping !== this.keepings || !this.hasUnsavedTextValue)
        return;
      this.hasOutstandingText ||= hasFailed;
      this.keptValue = [...texts];
      this.isAllKept = isComplete;
    };
  }

  public forgetKept(moduleId: string, key: string): void {
    this.keptValue = this.keptValue.filter(t => !t.isFor(moduleId, key));
  }

  public requestAsync(kind: CloseRequestKind = CloseRequestKind.Close): Promise<boolean> {
    if ((kind === CloseRequestKind.Close || kind === CloseRequestKind.Ask) && this.pending.size === 0 && Object.isUndefined(this.question)) {
      this.forgetDecision();
      this.clearKept();
      this.saves = 0;
      this.unconfirmedKeep = null;
    }
    if (kind === CloseRequestKind.Save && this.saves++ === 0)
      this.hasOutstandingText = false;
    if (kind === CloseRequestKind.Save || kind === CloseRequestKind.Keep)
      this.hasNewText = false;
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
      if (kind === CloseRequestKind.Keep)
        this.unconfirmedKeep = requestId;
      if (!this.send(requestId, kind)) {
        this.confirmKeep(requestId);
        finish(true);
      }
    });
  }

  public answer(requestId: unknown, isSaved: unknown, failures?: unknown): boolean {
    const finish = Object.isString(requestId) ? this.pending.get(requestId) : undefined;
    if (Object.isUndefined(finish) || !Object.isBoolean(isSaved))
      return false;
    this.isKeptByTimeoutValue = false;
    this.failuresValue = SaveFailure.listFrom(failures);
    finish(isSaved);
    this.confirmKeep(requestId);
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
    this.hasNewText = hasUnsavedText;
    this.hasOutstandingText = hasUnsavedText;
    this.clearKept();
    this.forgetDecision();
    this.question?.abort(reason);
    this.onReported();
  }

  private confirmKeep(requestId: unknown): void {
    if (this.unconfirmedKeep !== requestId)
      return;
    this.unconfirmedKeep = null;
    if (this.hasUnsavedTextValue)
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
