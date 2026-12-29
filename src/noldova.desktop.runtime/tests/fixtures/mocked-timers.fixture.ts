/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { syncBuiltinESMExports } from "node:module";
import { mock } from "node:test";

export class MockedTimersFixture implements Disposable {
  private readonly mocksImportedDelays: boolean;

  public constructor(mocksImportedDelays: boolean = false) {
    this.mocksImportedDelays = mocksImportedDelays;
    mock.timers.enable({ apis: ["setTimeout"] });
    if (mocksImportedDelays)
      syncBuiltinESMExports();
  }

  public tick(milliseconds: number): void {
    mock.timers.tick(milliseconds);
  }

  public async tickUntilAsync<T>(waiting: Promise<T>, step: number): Promise<T> {
    let isDone = false;
    void waiting.then(() => {
      isDone = true;
    }, () => {
      isDone = true;
    });
    while (!isDone) {
      await new Promise<void>(resolve => setImmediate(resolve));
      mock.timers.tick(step);
    }
    return await waiting;
  }

  public [Symbol.dispose](): void {
    mock.timers.reset();
    if (this.mocksImportedDelays)
      syncBuiltinESMExports();
  }
}
