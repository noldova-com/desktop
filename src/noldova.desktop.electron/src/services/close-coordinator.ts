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
import { TextAttempt } from "./text-attempt.js";

export class CloseCoordinator {
  private static readonly TEXT_CLEARED: symbol = Symbol();

  private readonly send: (requestId: string, kind: CloseRequestKind) => boolean;
  private readonly timeout: number;
  private readonly pending: Map<string, (canClose: boolean) => void> = new Map();
  private readonly timers: Map<string, ReturnType<typeof setTimeout>> = new Map();
  private attempt: TextAttempt;
  private drafts: readonly string[] = [];
  private reports: number = 0;
  private isKeptByTimeoutValue: boolean = false;
  private failuresValue: readonly SaveFailure[] = [];
  private confirmAsync: (signal: AbortSignal) => Promise<boolean> = () => Promise.resolve(false);
  private onReported: () => void = () => undefined;
  private question: AbortController | undefined;
  private decision: Promise<boolean> | undefined;

  public constructor(send: (requestId: string, kind: CloseRequestKind) => boolean, timeout: number) {
    ArgumentOutOfRangeException.throwIfNotPositiveInteger(timeout, Resources.timeoutParameter);

    this.send = send;
    this.timeout = timeout;
    this.attempt = this.createAttempt();
    this.question = undefined;
    this.decision = undefined;
  }

  public get hasUnsavedText(): boolean {
    return this.drafts.length > 0;
  }

  public get openDrafts(): readonly string[] {
    return this.drafts;
  }

  public get losesText(): boolean {
    return this.attempt.listLost(this.drafts).length > 0;
  }

  public get unacceptedLosses(): readonly string[] {
    return this.attempt.listUnaccepted(this.drafts);
  }

  public get isLastTextSettled(): boolean {
    return this.attempt.isSettled;
  }

  public get isLastTextDue(): boolean {
    return this.attempt.isDue;
  }

  public get kept(): readonly KeptModuleText[] {
    return this.attempt.listKept(this.drafts);
  }

  public get isKeptByTimeout(): boolean {
    return this.isKeptByTimeoutValue;
  }

  public get isLeftToPerson(): boolean {
    const hasAgreed = this.losesText && this.unacceptedLosses.length === 0;
    return !Object.isUndefined(this.question) || hasAgreed && (this.pending.size > 0 || this.attempt.isWaiting) || [...this.pending.keys()].some(t => !this.timers.has(t));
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

  public setUnsavedText(value: unknown, drafts?: unknown): boolean {
    const given = Object.isUndefined(drafts) ? [] : CloseCoordinator.listFrom(drafts);
    if (!Object.isBoolean(value) || Object.isNull(given))
      return false;
    this.reports++;
    this.report(value ? given.length > 0 ? given : [Resources.formatPageDraft(this.reports)] : [], value ? undefined : CloseCoordinator.TEXT_CLEARED);
    return true;
  }

  public startKeeping(drafts?: unknown): (texts: readonly KeptModuleText[], isComplete: boolean) => void {
    const { attempt } = this;
    const named = CloseCoordinator.listFrom(drafts);
    if (!Object.isNull(named))
      this.follow(named);
    const reported = this.drafts;
    return (texts, isComplete) => {
      if (Object.isNull(named))
        attempt.keep(new Map(reported.slice(0, 1).map(t => [t, texts])), new Set(isComplete ? reported : []));
      else
        attempt.keep(new Map(texts.map((t, index) => [named[index] ?? String.empty, [t]])), new Set(named.slice(0, texts.length)));
    };
  }

  public forgetKept(moduleId: string, key: string): void {
    this.attempt.forget(moduleId, key);
  }

  public requestAsync(kind: CloseRequestKind = CloseRequestKind.Close): Promise<boolean> {
    if (kind !== CloseRequestKind.Save && this.pending.size === 0 && Object.isUndefined(this.question))
      this.endAttempt();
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
    await this.attempt.askAsync(limit);
  }

  public endAttempt(): void {
    this.attempt.end();
    this.attempt = this.createAttempt();
    this.decision = undefined;
  }

  public answer(requestId: unknown, isSaved: unknown, failures?: unknown): boolean {
    if (this.attempt.answer(requestId, isSaved === true)) {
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
    this.report([]);
    for (const finish of [...this.pending.values()])
      finish(true);
  }

  private createAttempt(): TextAttempt {
    return new TextAttempt(t => this.send(t, CloseRequestKind.Keep));
  }

  private follow(drafts: readonly string[]): void {
    if (drafts.length === this.drafts.length && drafts.every(t => this.drafts.includes(t)))
      return;
    this.drafts = drafts;
    this.attempt.noteChange();
    if (Object.isUndefined(this.question))
      this.decision = undefined;
  }

  private report(drafts: readonly string[], reason?: symbol): void {
    const isLess = drafts.length > 0 && drafts.every(t => this.drafts.includes(t));
    this.drafts = drafts;
    this.attempt.noteChange();
    if (!isLess) {
      this.decision = undefined;
      this.question?.abort(reason);
    }
    this.onReported();
  }

  private async allowTimeoutAsync(): Promise<boolean> {
    while (this.unacceptedLosses.length > 0) {
      const decision = this.decision ?? this.askAsync();
      this.decision = decision;
      const canClose = await decision;
      this.isKeptByTimeoutValue = !canClose;
      if (!canClose)
        return false;
      if (this.decision === decision)
        this.decision = undefined;
    }
    return true;
  }

  private async askAsync(): Promise<boolean> {
    const question = new AbortController();
    const { attempt } = this;
    const lost = attempt.listLost(this.drafts);
    this.question = question;
    const canClose = await this.confirmAsync(question.signal).catch(() => false);
    if (this.question === question)
      this.question = undefined;
    if (question.signal.aborted)
      return question.signal.reason === CloseCoordinator.TEXT_CLEARED && !this.hasUnsavedText;
    if (canClose)
      attempt.accept(lost);
    return canClose;
  }

  private stopTimer(requestId: string): void {
    clearTimeout(this.timers.get(requestId));
    this.timers.delete(requestId);
  }

  private static listFrom(value: unknown): readonly string[] | null {
    const listed: readonly unknown[] = Array.isArray(value) ? value : [null];
    return listed.every(t => Object.isString(t)) ? listed : null;
  }
}
