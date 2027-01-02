/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IIpcEvent } from "../../src/interfaces/i-ipc-event.js";
import type { FakeMainProcessWindow } from "./fake-main-process-window.fixture.js";

export class SwitchingWindow {
  private readonly window: FakeMainProcessWindow;
  private heldBefore: boolean = false;
  private readTurn: number | null = null;

  public readonly event: IIpcEvent;
  public page: string = String.empty;
  public isAsking: boolean = false;
  public isOff: boolean = false;
  public hasTurn: boolean = false;
  public hasStarted: boolean = false;
  public isBehind: boolean = false;
  public isGone: boolean = false;

  public constructor(window: FakeMainProcessWindow, event: IIpcEvent) {
    this.window = window;
    this.event = event;
  }

  public get canWrite(): boolean {
    return this.hasTurn && (!this.isOff || this.hasStarted);
  }

  public get steps(): readonly string[] {
    return this.isGone ? ["reload"] : [
      ...this.isBehind && !Object.isNull(this.turn) ? ["apply"] : [],
      ...!this.isAsking ? ["off", "on"] : [],
      ...this.hasTurn && this.isOff && !this.hasStarted ? ["start"] : [],
      ...this.canWrite ? ["write", "fail"] : [],
      ...this.isAsking || this.isBehind ? ["exit"] : []
    ];
  }

  public get turn(): number | null {
    const sent = this.sentLast("desktop:applySwitch");
    return Object.isNumber(sent) ? sent : this.readTurn;
  }

  public set turn(turn: number | null) {
    this.clear();
    this.readTurn = turn;
  }

  public get isHeld(): boolean {
    const sent = this.sentLast("desktop:holdInput");
    return sent === undefined ? this.heldBefore : sent === true;
  }

  public exit(): void {
    this.window.webContents.goAway("clean-exit");
  }

  public forget(): void {
    this.isAsking = false;
    this.hasTurn = false;
    this.hasStarted = false;
  }

  public clear(): void {
    this.heldBefore = this.isHeld;
    this.window.webContents.sent.splice(0);
    this.readTurn = null;
  }

  private sentLast(channel: string): unknown {
    return this.window.webContents.sent.filter(t => t[0] === channel).at(-1)?.[1];
  }
}
