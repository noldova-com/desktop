/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { SQLInputValue, SQLOutputValue } from "node:sqlite";

import { Resources } from "../resources.js";

export class BackgroundRead {
  private readonly answer: PromiseWithResolvers<Record<string, SQLOutputValue>[]> = Promise.withResolvers();
  private readonly signal: AbortSignal;
  private readonly abort: () => void;

  public readonly statement: string;
  public readonly values: readonly SQLInputValue[];

  public constructor(statement: string, values: readonly SQLInputValue[], signal: AbortSignal, onAborted: (read: BackgroundRead) => void) {
    this.statement = statement;
    this.values = values.map(t => ArrayBuffer.isView(t) ? new Uint8Array(t.buffer, t.byteOffset, t.byteLength).slice() : t);
    this.signal = signal;
    this.abort = () => {
      onAborted(this);
      this.refuse(signal.reason);
    };
    signal.addEventListener(Resources.abortEvent, this.abort, { once: true });
  }

  public get rows(): Promise<Record<string, SQLOutputValue>[]> {
    return this.answer.promise;
  }

  public finish(rows: Record<string, SQLOutputValue>[]): void {
    this.signal.removeEventListener(Resources.abortEvent, this.abort);
    this.answer.resolve(rows);
  }

  public refuse(error: unknown): void {
    this.signal.removeEventListener(Resources.abortEvent, this.abort);
    this.answer.reject(error);
  }
}
