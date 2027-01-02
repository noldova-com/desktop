/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { SwitchTurn } from "../models/switch-turn.js";
import type { WindowRegistry } from "../models/window-registry.js";
import { Resources } from "../resources.js";
import type { OpenWindow } from "./open-window.js";

export class InputHold {
  private readonly windows: WindowRegistry;
  private isQuitting: boolean = false;
  private turn: SwitchTurn | null = null;
  private turns: number = 0;
  private last: Promise<unknown> = Promise.resolve();

  public constructor(windows: WindowRegistry) {
    this.windows = windows;
  }

  public holdToQuit(isHeld: boolean): void {
    this.isQuitting = isHeld;
    this.tell();
  }

  public async takeTurnAsync(asker: OpenWindow | null): Promise<boolean> {
    if (Object.isNull(asker))
      return false;
    const turn = new SwitchTurn(asker, ++this.turns);
    if (!this.followPage(turn, asker, () => this.finish(turn, turn.isWriting)))
      return false;
    const before = this.last;
    this.last = Promise.all([before, turn.over]);
    await before;
    if (turn.isOver)
      return false;
    this.turn = turn;
    return true;
  }

  public startTurnOff(asker: OpenWindow | null, moduleIds: unknown): boolean {
    const turn = this.turnOf(asker);
    const ids: readonly unknown[] = Array.isArray(moduleIds) ? moduleIds : [];
    if (Object.isNull(turn) || ids.length === 0 || !ids.every(t => Object.isString(t)))
      return false;
    turn.moduleIds = ids;
    this.tell();
    return true;
  }

  public async saveAsync(asker: OpenWindow | null): Promise<readonly object[] | null> {
    const turn = this.turnOf(asker);
    if (Object.isNull(turn))
      return null;
    return await Promise.all(this.windows.all.filter(t => t !== asker && !t.window.isDestroyed())
      .map(async t => ({ title: t.window.getTitle(), failures: await t.saveModulesAsync(turn.moduleIds) })));
  }

  public noteLateText(window: OpenWindow | null): void {
    if (!Object.isNull(window) && !Object.isNull(this.turn))
      this.turn.hasLateText = true;
  }

  public commit(asker: OpenWindow | null): boolean {
    const turn = this.turnOf(asker);
    if (Object.isNull(turn) || turn.hasLateText)
      return false;
    turn.isWriting = true;
    return true;
  }

  public async endTurnAsync(asker: OpenWindow | null, isWritten: unknown): Promise<boolean> {
    const turn = this.turnOf(asker);
    if (Object.isNull(turn))
      return false;
    this.finish(turn, isWritten === true);
    await turn.over;
    return true;
  }

  public noteApplied(window: OpenWindow | null, number: unknown): void {
    if (!Object.isNull(window) && !Object.isNull(this.turn) && this.turn.number === number)
      this.letGo(this.turn, window);
  }

  public read(window: OpenWindow | null): object | null {
    if (Object.isNull(window))
      return null;
    const turn = this.turn?.isApplying === true ? this.turn : null;
    if (!Object.isNull(turn))
      this.waitFor(turn, window);
    return { isHeld: this.isHeld, moduleIds: this.moduleIds, turn: turn?.number ?? null };
  }

  public showAsker(window: OpenWindow | null): void {
    if (!Object.isNull(window) && window !== this.turn?.asker)
      this.turn?.asker.comeForward();
  }

  private get isHeld(): boolean {
    return this.isQuitting || this.moduleIds.length > 0;
  }

  private get moduleIds(): readonly string[] {
    return this.turn?.moduleIds ?? [];
  }

  private turnOf(asker: OpenWindow | null): SwitchTurn | null {
    return !Object.isNull(asker) && this.turn?.asker === asker ? this.turn : null;
  }

  private followPage(turn: SwitchTurn, window: OpenWindow, onGone: () => void): boolean {
    const signal = this.windows.findPage(window.window.webContents.id)?.signal;
    if (Object.isUndefined(signal) || signal.aborted)
      return false;
    signal.addEventListener(Resources.abortEvent, onGone, { once: true, signal: turn.signal });
    return true;
  }

  private finish(turn: SwitchTurn, isWritten: boolean): void {
    if (turn.isOver || turn.isApplying)
      return;
    if (isWritten) {
      turn.isApplying = true;
      for (const open of this.windows.all.filter(t => !t.window.isDestroyed()))
        this.waitFor(turn, open);
    }
    if (turn.waitingFor.size === 0) {
      this.end(turn);
      return;
    }
    turn.limit = setTimeout(() => this.end(turn), Resources.switchAppliedLimit);
    this.windows.sendToAll(Resources.applySwitchChannel, turn.number);
  }

  private waitFor(turn: SwitchTurn, window: OpenWindow): void {
    if (this.followPage(turn, window, () => this.letGo(turn, window)))
      turn.waitingFor.add(window);
  }

  private letGo(turn: SwitchTurn, window: OpenWindow): void {
    if (turn.waitingFor.delete(window) && turn.waitingFor.size === 0)
      this.end(turn);
  }

  private end(turn: SwitchTurn): void {
    turn.end();
    if (this.turn !== turn)
      return;
    this.turn = null;
    this.tell();
  }

  private tell(): void {
    this.windows.sendToAll(Resources.holdInputChannel, this.isHeld, this.moduleIds);
  }
}
