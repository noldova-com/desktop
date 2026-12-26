/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createContext, runInContext } from "node:vm";

import "@noldova/context.core";
import type { JsonObject } from "@noldova/context.json";

import { Resources } from "../../src/resources.js";

export class FakeWheelPage {
  private readonly page: object;
  private timers: readonly (() => void)[] = [];

  public readonly told: string[] = [];
  public listeners: readonly ((event: object) => void)[] = [];
  public options: object = {};
  public now: number = 0;

  public constructor() {
    this.page = createContext({
      addEventListener: (_type: string, listener: (event: object) => void, options: object) => {
        this.listeners = [...this.listeners, listener];
        this.options = options;
      },
      removeEventListener: (_type: string, listener: (event: object) => void) => {
        this.listeners = this.listeners.filter(t => t !== listener);
      },
      devicePixelRatio: 2,
      performance: { now: () => this.now },
      noldovaNoteWheel: (report: string) => this.told.push(report),
      setTimeout: (action: () => void) => {
        this.timers = [...this.timers, action];
      }
    });
  }

  public hold(isHeld: boolean): void {
    runInContext(Resources.formatHoldWheel(isHeld), this.page);
  }

  public turn(timeStamp: number, change: JsonObject = {}): boolean {
    let isStopped = false;
    const event = {
      isTrusted: true, cancelable: true, defaultPrevented: false, ctrlKey: false, metaKey: true, deltaX: 0, deltaY: 4, wheelDeltaY: 0, timeStamp, ...change,
      preventDefault: () => {
        isStopped = true;
      }
    };
    for (const listener of this.listeners)
      listener(event);
    return isStopped;
  }

  public runTimers(): void {
    const { timers } = this;
    this.timers = [];
    for (const run of timers)
      run();
  }
}
