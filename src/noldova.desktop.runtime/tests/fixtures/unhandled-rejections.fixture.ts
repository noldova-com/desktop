/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class UnhandledRejectionsFixture implements Disposable {
  private readonly note: (error: unknown) => void = error => void this.errors.push(error);

  public readonly errors: unknown[] = [];

  public constructor() {
    process.on("unhandledRejection", this.note);
  }

  public [Symbol.dispose](): void {
    process.off("unhandledRejection", this.note);
  }
}
