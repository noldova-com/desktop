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
  public settled: number = 0;

  public constructor(held: string) {
    const flushing = new DatabaseFlush();
    const run = flushing.runAsync.bind(flushing);
    void this.gate.promise.catch(() => undefined);
    const holding = mock.method(DatabaseFlush.prototype, "runAsync", async (file: string): Promise<void> => {
      if (file !== held)
        return await run(file);
      this.held.push(file);
      try {
        await this.gate.promise;
        return await run(file);
      }
      finally {
        this.settled += 1;
      }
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
}
