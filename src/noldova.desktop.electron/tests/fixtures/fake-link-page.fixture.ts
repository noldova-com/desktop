/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type Context, createContext, runInContext } from "node:vm";

import "@noldova/context.core";

import { Resources } from "../../src/resources.js";

class FakeLinkElement {
  public readonly href: string;

  public constructor(href: string) {
    this.href = href;
  }

  public closest(): FakeLinkElement | null {
    return this.href.length === 0 ? null : this;
  }
}

export class FakeLinkPage {
  private readonly listeners: Map<string, ((event: object) => void)[]> = new Map();
  private readonly page: Context;
  public time: number = 1000;

  public constructor() {
    this.page = createContext({
      URL, Element: FakeLinkElement, performance: { now: () => this.time },
      addEventListener: (type: string, listener: (event: object) => void) => this.listeners.set(type, [...this.listeners.get(type) ?? [], listener])
    });
    runInContext(Resources.linkRecordScript, this.page);
  }

  public down(at: number = this.time): void {
    this.send("pointerdown", { timeStamp: at });
  }

  public key(key: string, isRepeat: boolean = false): void {
    this.send("keydown", { key, repeat: isRepeat });
  }

  public click(address: string = String.empty, detail: number = 1): void {
    this.send("click", { target: new FakeLinkElement(address), detail, defaultPrevented: false });
  }

  public run(code: string): unknown {
    return runInContext(code, this.page);
  }

  public async runAsync(code: string): Promise<unknown> {
    await Promise.resolve();
    return this.run(code);
  }

  private send(type: string, values: object): void {
    for (const listener of this.listeners.get(type) ?? [])
      listener({ isTrusted: true, timeStamp: this.time, ...values });
  }
}
