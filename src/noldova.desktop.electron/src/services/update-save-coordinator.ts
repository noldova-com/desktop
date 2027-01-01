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

import { SaveFailure } from "../models/save-failure.js";
import { Resources } from "../resources.js";

export class UpdateSaveCoordinator {
  private readonly send: (requestId: string, moduleIds: readonly string[] | null) => boolean;
  private readonly timeout: number;
  private readonly pending: Map<string, (problems: unknown, isGone: boolean) => boolean> = new Map();
  private answers: number = 0;

  public constructor(send: (requestId: string, moduleIds: readonly string[] | null) => boolean, timeout: number) {
    ArgumentOutOfRangeException.throwIfNotPositiveInteger(timeout, Resources.timeoutParameter);

    this.send = send;
    this.timeout = timeout;
  }

  public requestAsync(window: number): Promise<readonly string[]> {
    return this.askAsync(null, t => UpdateSaveCoordinator.readTexts(t), () => [Resources.formatWindowSaveUnanswered(window)], [Resources.formatWindowSaveGone(window)]);
  }

  public requestModulesAsync(moduleIds: readonly string[]): Promise<readonly SaveFailure[]> {
    return this.askAsync(moduleIds, t => UpdateSaveCoordinator.readFailures(t, moduleIds.length),
      () => [new SaveFailure(String.empty, String.empty, false, false, [Resources.formatSilence(this.answers)])], []);
  }

  public answer(requestId: unknown, problems: unknown): boolean {
    this.answers++;
    const finish = Object.isString(requestId) ? this.pending.get(requestId) : undefined;
    return finish?.(problems, false) ?? false;
  }

  public release(): void {
    for (const finish of [...this.pending.values()])
      finish(null, true);
  }

  private askAsync<T>(moduleIds: readonly string[] | null, read: (problems: unknown) => readonly T[] | null, unanswered: () => readonly T[], gone: readonly T[]): Promise<readonly T[]> {
    const requestId = randomUUID();
    return new Promise<readonly T[]>(resolve => {
      const timer = setTimeout(() => finish(unanswered()), this.timeout);
      const finish = (problems: readonly T[]): void => {
        clearTimeout(timer);
        this.pending.delete(requestId);
        resolve(problems);
      };
      this.pending.set(requestId, (value, isGone) => {
        const problems = isGone ? gone : read(value);
        if (Object.isNull(problems))
          return false;
        finish(problems);
        return true;
      });
      if (!this.send(requestId, moduleIds))
        finish(gone);
    });
  }

  private static readTexts(problems: unknown): readonly string[] | null {
    const texts: readonly unknown[] = Array.isArray(problems) ? problems : [null];
    return texts.every(t => Object.isString(t)) ? texts : null;
  }

  private static readFailures(problems: unknown, limit: number): readonly SaveFailure[] | null {
    const failures = SaveFailure.listFrom(problems, limit);
    return Array.isArray(problems) && failures.length === problems.length ? failures : null;
  }
}
