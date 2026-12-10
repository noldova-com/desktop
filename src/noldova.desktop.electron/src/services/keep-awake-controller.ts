/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ShellMethods, WorkReport } from "@noldova/desktop.protocol";

import type { IPowerSaveHost } from "../interfaces/i-power-save-host.js";
import { Resources } from "../resources.js";
import type { RuntimeCaller } from "./runtime-caller.js";

export class KeepAwakeController {
  private readonly host: IPowerSaveHost;
  private readonly runtime: RuntimeCaller;
  private readonly log: (text: string) => void;
  private latest: WorkReport | null = null;
  private block: number | null = null;
  private epoch: number = 0;

  public constructor(host: IPowerSaveHost, runtime: RuntimeCaller, log: (text: string) => void) {
    this.host = host;
    this.runtime = runtime;
    this.log = log;
  }

  public get isHeld(): boolean {
    return !Object.isNull(this.block);
  }

  public async refreshAsync(): Promise<void> {
    const epoch = this.epoch;
    const response = await this.runtime.callAsync(ShellMethods.awake, null);
    if (epoch !== this.epoch)
      return;
    const failure = response.failure;
    if (Object.isUndefined(failure))
      this.receive(response.payload);
    else
      this.log(Resources.formatAwakeNotRead(failure.message));
  }

  public receive(payload: unknown): void {
    try {
      const report = WorkReport.fromJson(payload);
      if (!report.isNewerThan(this.latest))
        return;
      this.latest = report;
      if (report.descriptions.length === 0)
        this.letGo();
      else
        this.hold();
    }
    catch (error) {
      this.log(Resources.formatAwakeNotRead(String(error)));
    }
  }

  public disconnect(): void {
    this.epoch++;
    this.latest = null;
    this.letGo();
  }

  private hold(): void {
    if (Object.isNull(this.block))
      this.block = this.host.start(Resources.preventAppSuspension);
  }

  private letGo(): void {
    const block = this.block;
    this.block = null;
    if (!Object.isNull(block))
      this.host.stop(block);
  }
}
