/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { WorkflowShellFixture } from "./workflow-shell.fixture.ts";

export class WorkflowShellsFixture implements AsyncDisposable {
  private readonly waiting: WorkflowShellFixture[];

  private constructor(waiting: WorkflowShellFixture[]) {
    this.waiting = waiting;
  }

  public static async startAsync(count: number): Promise<WorkflowShellsFixture> {
    return new WorkflowShellsFixture(await Promise.all(Array.from({ length: count }, () => WorkflowShellFixture.startAsync())));
  }

  public take(): WorkflowShellFixture {
    const shell = this.waiting.pop();
    if (shell === undefined)
      throw new Error("Every shell the test file started has run its step, so start one more for each run it makes.");
    return shell;
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    await Promise.all(this.waiting.splice(0).map(t => t[Symbol.asyncDispose]()));
  }
}
