/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class ShortErrorsFixture implements Disposable {
  private readonly limit: number = Error.stackTraceLimit;

  public constructor() {
    Error.stackTraceLimit = 0;
  }

  public [Symbol.dispose](): void {
    Error.stackTraceLimit = this.limit;
  }
}
