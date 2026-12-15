/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class WaitingHandle implements Disposable {
  private readonly finish: (handle: WaitingHandle) => void;

  public constructor(finish: (handle: WaitingHandle) => void) {
    this.finish = finish;
  }

  public [Symbol.dispose](): void {
    this.finish(this);
  }
}
