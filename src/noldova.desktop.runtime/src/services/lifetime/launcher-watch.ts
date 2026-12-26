/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFile } from "node:fs/promises";
import type { Writable } from "node:stream";

import "@noldova/context.core";
import type { UpdateProcess } from "@noldova/desktop.protocol";

import { Resources } from "../../resources.js";
import { FilePresence } from "../files/file-presence.js";
import type { ProcessPresence } from "../installation/process-presence.js";
import { ProcessSignals } from "../process/process-signals.js";

export class LauncherWatch implements Disposable {
  private readonly record: string;
  private readonly presence: ProcessPresence;
  private readonly interval: number;
  private readonly onGone: () => void;
  private readonly diagnostics: Writable;
  private launcher: UpdateProcess | null = null;
  private failures: number = 0;
  private timer: NodeJS.Timeout | undefined;
  private isReached: boolean = false;
  private isDisposed: boolean = false;

  public constructor(record: string, presence: ProcessPresence, interval: number, onGone: () => void, diagnostics: Writable) {
    this.record = record;
    this.presence = presence;
    this.interval = interval;
    this.onGone = onGone;
    this.diagnostics = diagnostics;
    this.timer = undefined;
  }

  public reach(): void {
    this.isReached = true;
  }

  public async checkAsync(): Promise<void> {
    if (this.isDisposed)
      return;
    const isGone = await this.isGoneAsync().then(t => {
      this.failures = 0;
      return t;
    }, (error: unknown) => this.fail(error));
    if (this.isDisposed || Object.isNull(isGone))
      return;
    if (isGone)
      this.onGone();
    else
      this.timer = setTimeout(() => void this.checkAsync(), this.interval);
  }

  public [Symbol.dispose](): void {
    this.isDisposed = true;
    clearTimeout(this.timer);
  }

  private fail(error: unknown): false | null {
    this.failures++;
    if (this.failures < Resources.launcherFailureLimit)
      return false;
    this.diagnostics.write(Resources.formatLauncherUnknown(String(error)));
    return null;
  }

  private async isGoneAsync(): Promise<boolean | null> {
    const isGone = await this.lookAsync();
    if (isGone !== true)
      return isGone;
    const hasRecord = await FilePresence.existsAsync(this.record);
    return hasRecord || !this.isReached ? true : null;
  }

  private async lookAsync(): Promise<boolean | null> {
    const text = await FilePresence.unlessMissingAsync(readFile(this.record, Resources.utf8Encoding));
    if (Object.isNull(text) && this.isReached)
      return null;
    if (!Object.isNull(this.launcher))
      return !await this.presence.isRunningAsync(this.launcher);
    if (Object.isNull(text) || !Resources.processIdPattern.test(text))
      return null;
    const processId = Number(text);
    const [launcher] = await this.presence.stampAsync([[processId, Resources.launcherRole]]);
    if (Object.isUndefined(launcher))
      return !ProcessSignals.isRunning(processId);
    this.launcher = launcher;
    return false;
  }
}
