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
  private static readonly FRAME: number = 16;

  private readonly page: object;
  private readonly timers: Map<number, () => void> = new Map<number, () => void>();
  private readonly frames: Map<number, () => void> = new Map<number, () => void>();
  private lastWait: number = 0;
  private time: number = 0;

  public readonly told: string[] = [];
  public listeners: readonly ((event: object) => void)[] = [];
  public options: object = {};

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
      performance: { now: () => this.time },
      noldovaNoteWheel: (report: string) => this.told.push(report),
      setTimeout: (action: () => void) => this.wait(this.timers, action),
      clearTimeout: (timer: number | undefined) => FakeWheelPage.drop(this.timers, timer),
      requestAnimationFrame: (action: () => void) => this.wait(this.frames, action),
      cancelAnimationFrame: (frame: number | undefined) => FakeWheelPage.drop(this.frames, frame)
    });
  }

  public hold(isHeld: boolean): void {
    runInContext(Resources.formatHoldWheel(isHeld), this.page);
  }

  public turn(timeStamp: number, change: JsonObject = {}): boolean {
    this.time = Math.max(this.time, timeStamp);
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

  public pass(until: number): void {
    while (this.time + FakeWheelPage.FRAME < until) {
      this.time += FakeWheelPage.FRAME;
      FakeWheelPage.run(this.frames);
    }
    this.time = Math.max(this.time, until);
  }

  public block(until: number): void {
    this.time = until;
  }

  public draw(): void {
    FakeWheelPage.run(this.frames);
  }

  public zoom(factor: number): void {
    Reflect.set(this.page, "devicePixelRatio", 2 * factor);
  }

  public runTimers(): void {
    FakeWheelPage.run(this.timers);
  }

  public rest(): void {
    this.runTimers();
    this.draw();
  }

  private wait(waits: Map<number, () => void>, action: () => void): number {
    this.lastWait += 1;
    waits.set(this.lastWait, action);
    return this.lastWait;
  }

  private static drop(waits: Map<number, () => void>, id: number | undefined): void {
    if (!Object.isUndefined(id))
      waits.delete(id);
  }

  private static run(waits: Map<number, () => void>): void {
    const waiting = [...waits.values()];
    waits.clear();
    for (const run of waiting)
      run();
  }
}
