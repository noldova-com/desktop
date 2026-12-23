/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mock } from "node:test";

import { DatabaseFlush } from "../../src/services/database/database-flush.js";

export class HeldFlushFixture implements Disposable {
  private readonly gate: PromiseWithResolvers<void> = Promise.withResolvers<void>();
  private readonly restore: () => void;

  public readonly held: string[] = [];
  public readonly flushes: DatabaseFlush[] = [];
  public settled: number = 0;

  public constructor(held: string) {
    const run = DatabaseFlush.prototype.runAsync;
    const hold = this.holdAsync.bind(this);
    void this.gate.promise.catch(() => undefined);
    const holding = mock.method(DatabaseFlush.prototype, "runAsync", function (this: DatabaseFlush, file: string, statement?: string): Promise<void> {
      return file === held ? hold(this, file, () => run.call(this, file, statement)) : run.call(this, file, statement);
    });
    this.restore = () => holding.mock.restore();
  }

  public release(): void {
    this.gate.resolve();
  }

  public fail(code: string): void {
    this.gate.reject(Object.assign(new Error(`${code}: held by the test`), { code }));
  }

  public [Symbol.dispose](): void {
    this.release();
    this.restore();
  }

  private async holdAsync(flush: DatabaseFlush, file: string, run: () => Promise<void>): Promise<void> {
    this.held.push(file);
    this.flushes.push(flush);
    try {
      await this.gate.promise;
      return await run();
    }
    finally {
      this.settled += 1;
    }
  }
}
