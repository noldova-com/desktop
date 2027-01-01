/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";

import "@noldova/context.core";

export class LastTextQuestion {
  private readonly send: (requestId: string) => boolean;
  private requestId: string | null = null;
  private isConfirmedValue: boolean = false;
  private hasChanged: boolean = false;
  private waiting: PromiseWithResolvers<void> | undefined;
  private timer: NodeJS.Timeout | undefined;

  public constructor(send: (requestId: string) => boolean) {
    this.send = send;
    this.waiting = undefined;
    this.timer = undefined;
  }

  public get isAsked(): boolean {
    return !Object.isNull(this.requestId);
  }

  public get isConfirmed(): boolean {
    return this.isConfirmedValue;
  }

  public get isSettled(): boolean {
    return this.isAsked && Object.isUndefined(this.waiting);
  }

  public get isDue(): boolean {
    return !this.isAsked || this.hasChanged;
  }

  public askAsync(limit: number): Promise<void> {
    const requestId = randomUUID();
    const waiting = this.waiting ?? Promise.withResolvers<void>();
    clearTimeout(this.timer);
    this.requestId = requestId;
    this.isConfirmedValue = false;
    this.hasChanged = false;
    this.waiting = waiting;
    this.timer = setTimeout(() => this.settle(false), limit);
    if (!this.send(requestId))
      this.settle(false);
    return waiting.promise;
  }

  public answer(requestId: unknown, isConfirmed: boolean): boolean {
    if (!this.isAsked || requestId !== this.requestId)
      return false;
    if (Object.isUndefined(this.waiting))
      this.noteChange();
    else
      this.settle(isConfirmed);
    return true;
  }

  public noteChange(): void {
    if (!this.isSettled)
      return;
    this.isConfirmedValue = false;
    this.hasChanged = true;
  }

  public forget(): void {
    this.settle(false);
    this.requestId = null;
  }

  private settle(isConfirmed: boolean): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.isConfirmedValue = isConfirmed;
    this.waiting?.resolve();
    this.waiting = undefined;
  }
}
