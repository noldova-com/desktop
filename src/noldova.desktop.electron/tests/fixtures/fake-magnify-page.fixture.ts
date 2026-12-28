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

export class FakeMagnifyPage {
  private readonly page: object;
  private listener: ((event: object) => void) | null = null;
  private waiting: (() => void)[] = [];

  public readonly view = { scale: 1, offsetLeft: 0, offsetTop: 0 };
  public readonly told: string[] = [];
  public readonly steps: string[] = [];
  public readonly style = { direction: "ltr", writingMode: "horizontal-tb", paddingLeft: "1px", paddingTop: "1px" };

  public constructor(isInner: boolean = false, hasRoot: boolean = true) {
    const root = {
      getBoundingClientRect: () => ({ left: 5, top: -90 }),
      animate: (frames: readonly object[]) => {
        this.steps.push(`hold ${JSON.stringify(frames[0])} ${frames.length}`);
        return { pause: () => this.steps.push("pause"), cancel: () => this.steps.push("cancel") };
      },
      scrollIntoView: (options: object) => this.steps.push(`scroll ${JSON.stringify(options)}`)
    };
    this.page = createContext({
      addEventListener: (_type: string, listener: (event: object) => void) => {
        this.listener = listener;
      },
      document: { documentElement: hasRoot ? root : null },
      frame: { clientLeft: 2, clientTop: 1, offsetWidth: 200, offsetHeight: 100, getBoundingClientRect: () => ({ left: 120, top: 26, width: 400, height: 100 }) },
      getComputedStyle: () => this.style,
      noldovaNoteHistory: (report: string) => this.told.push(report),
      parent: isInner ? "page" : "self",
      scrollX: 0,
      scrollY: 100,
      self: "self",
      setTimeout: (action: () => void) => this.waiting.push(action),
      top: isInner ? {} : { visualViewport: this.view },
      visualViewport: this.view
    });
    runInContext(Resources.magnifyScript, this.page);
  }

  public get margins(): readonly string[] {
    return this.steps.filter(t => t.startsWith("hold ")).map(t => t.split("\"")[3] ?? String.empty);
  }

  public hold(x: number, y: number): void {
    runInContext(Resources.formatHoldView(x, y), this.page);
  }

  public find(x: number, y: number): unknown {
    return runInContext(`(${Resources.formatFindPlace(x, y)}).call(frame)`, this.page);
  }

  public pinch(timeStamp: number, deltaY: number, change: JsonObject = {}): void {
    const clientX = 60;
    const clientY = 40;
    this.listener?.({ isTrusted: true, ctrlKey: true, defaultPrevented: false, clientX, clientY, deltaY, wheelDeltaY: 120, timeStamp, ...change });
    for (const run of this.waiting.splice(0))
      run();
  }

  public place(scale: number): void {
    runInContext(Resources.formatPlaceView(scale), this.page);
  }
}
