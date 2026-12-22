/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { MessagePort } from "node:worker_threads";

export class FailingWorkerStartFixture implements Disposable {
  private readonly postMessage: typeof MessagePort.prototype.postMessage = MessagePort.prototype.postMessage;

  public constructor(message: string) {
    MessagePort.prototype.postMessage = () => {
      throw new Error(message);
    };
  }

  public [Symbol.dispose](): void {
    MessagePort.prototype.postMessage = this.postMessage;
  }
}
