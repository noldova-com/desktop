/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class TrayHostRun {
  public readonly status: number | null;
  public readonly output: string;
  public readonly errors: string;
  public readonly calls: readonly string[];
  public readonly hostProcess: number | null;
  public readonly hostLog: string;

  public constructor(status: number | null, output: string, errors: string, calls: readonly string[], hostProcess: number | null, hostLog: string) {
    this.status = status;
    this.output = output;
    this.errors = errors;
    this.calls = calls;
    this.hostProcess = hostProcess;
    this.hostLog = hostLog;
  }
}
