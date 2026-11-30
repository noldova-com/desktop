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
import { Resources } from "../resources.js";

export class CloseCoordinator {
  private readonly send: (requestId: string, kind: CloseRequestKind) => boolean;
  private readonly timeout: number;
  private readonly pending: Map<string, (canClose: boolean) => void> = new Map();
  private readonly timers: Map<string, ReturnType<typeof setTimeout>> = new Map();

  public constructor(send: (requestId: string, kind: CloseRequestKind) => boolean, timeout: number) {
    ArgumentOutOfRangeException.throwIfNotPositiveInteger(timeout, Resources.timeoutParameter);

    this.send = send;
    this.timeout = timeout;
  }

  public requestAsync(kind: CloseRequestKind = CloseRequestKind.Close): Promise<boolean> {
    const requestId = randomUUID();
    return new Promise<boolean>(resolve => {
      const finish = (canClose: boolean): void => {
        this.stopTimer(requestId);
        this.pending.delete(requestId);
        resolve(canClose);
      };
      this.timers.set(requestId, setTimeout(() => finish(true), this.timeout));
      this.pending.set(requestId, finish);
      if (!this.send(requestId, kind))
        finish(true);
    });
  }

  public answer(requestId: unknown, isSaved: unknown): boolean {
    const finish = Object.isString(requestId) ? this.pending.get(requestId) : undefined;
    if (Object.isUndefined(finish) || !Object.isBoolean(isSaved))
      return false;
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
    for (const finish of [...this.pending.values()])
      finish(true);
  }

  private stopTimer(requestId: string): void {
    clearTimeout(this.timers.get(requestId));
    this.timers.delete(requestId);
  }
}
