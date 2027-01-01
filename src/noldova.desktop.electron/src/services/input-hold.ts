/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { TurnOffAttempt } from "../models/turn-off-attempt.js";
import type { WindowRegistry } from "../models/window-registry.js";
import { Resources } from "../resources.js";
import type { OpenWindow } from "./open-window.js";

export class InputHold {
  private readonly windows: WindowRegistry;
  private isQuitting: boolean = false;
  private attempt: TurnOffAttempt | null = null;

  public constructor(windows: WindowRegistry) {
    this.windows = windows;
  }

  public holdToQuit(isHeld: boolean): void {
    this.isQuitting = isHeld;
    this.tell([]);
  }

  public start(asker: OpenWindow | null, moduleIds: unknown): boolean {
    const ids: readonly unknown[] = Array.isArray(moduleIds) ? moduleIds : [];
    if (Object.isNull(asker) || !Object.isNull(this.attempt) || ids.length === 0 || !ids.every(t => Object.isString(t)))
      return false;
    const attempt = new TurnOffAttempt(asker, ids);
    this.attempt = attempt;
    this.windows.findPage(asker.window.webContents.id)?.signal.addEventListener(Resources.abortEvent, () => this.finish(attempt, attempt.isWriting), { once: true });
    this.tell([]);
    return true;
  }

  public async saveAsync(asker: OpenWindow | null): Promise<readonly object[] | null> {
    const attempt = this.attemptOf(asker);
    if (Object.isNull(attempt))
      return null;
    return await Promise.all(this.windows.all.filter(t => t !== asker && !t.window.isDestroyed())
      .map(async t => ({ title: t.window.getTitle(), failures: await t.saveModulesAsync(attempt.moduleIds) })));
  }

  public noteLateText(window: OpenWindow | null): void {
    if (!Object.isNull(window) && !Object.isNull(this.attempt))
      this.attempt.hasLateText = true;
  }

  public commit(asker: OpenWindow | null): boolean {
    const attempt = this.attemptOf(asker);
    if (Object.isNull(attempt) || attempt.hasLateText)
      return false;
    attempt.isWriting = true;
    return true;
  }

  public end(asker: OpenWindow | null, isOff: unknown): boolean {
    const attempt = this.attemptOf(asker);
    if (Object.isNull(attempt))
      return false;
    this.finish(attempt, isOff === true);
    return true;
  }

  public read(window: OpenWindow | null): object | null {
    return Object.isNull(window) ? null : { isHeld: this.isHeld, moduleIds: this.moduleIds };
  }

  public showAsker(window: OpenWindow | null): void {
    if (!Object.isNull(window) && window !== this.attempt?.asker)
      this.attempt?.asker.comeForward();
  }

  private get isHeld(): boolean {
    return this.isQuitting || !Object.isNull(this.attempt);
  }

  private get moduleIds(): readonly string[] {
    return this.attempt?.moduleIds ?? [];
  }

  private attemptOf(asker: OpenWindow | null): TurnOffAttempt | null {
    return !Object.isNull(asker) && this.attempt?.asker === asker ? this.attempt : null;
  }

  private finish(attempt: TurnOffAttempt, isOff: boolean): void {
    if (this.attempt !== attempt)
      return;
    this.attempt = null;
    this.tell(isOff ? attempt.moduleIds : []);
  }

  private tell(leaving: readonly string[]): void {
    this.windows.sendToAll(Resources.holdInputChannel, this.isHeld, [...this.moduleIds, ...leaving]);
  }
}
