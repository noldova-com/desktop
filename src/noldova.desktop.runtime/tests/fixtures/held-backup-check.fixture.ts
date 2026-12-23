/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mock } from "node:test";

import { type OwnedProcess, ProcessRequest, ProcessSupervisor } from "@noldova/desktop.runtime";

export class HeldBackupCheckFixture implements Disposable {
  private readonly restore: () => void;
  private readonly startedValue: PromiseWithResolvers<OwnedProcess> = Promise.withResolvers<OwnedProcess>();

  public constructor() {
    const start = ProcessSupervisor.prototype.startAsync;
    const started = this.startedValue;
    const holding = mock.method(ProcessSupervisor.prototype, "startAsync",
      async function(this: ProcessSupervisor, moduleId: string, request: ProcessRequest): Promise<OwnedProcess> {
        const held = await start.call(this, moduleId,
          new ProcessRequest(request.program, ["-e", "setInterval(() => undefined, 60000)"], request.workingFolder, request.environment, request.inherit, request.signal));
        started.resolve(held);
        return held;
      });
    this.restore = () => holding.mock.restore();
  }

  public get started(): Promise<OwnedProcess> {
    return this.startedValue.promise;
  }

  public [Symbol.dispose](): void {
    this.restore();
  }
}
