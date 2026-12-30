/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type Context, createContext, runInContext } from "node:vm";

import { Resources } from "../../src/resources.js";

export class FakeLayerPage {
  private readonly page: Context;
  private readonly listeners: [string, (event: object) => void][] = [];
  private readonly timers: [() => void, number][] = [];
  private readonly body: object = { localName: "body" };
  private readonly root: object = { localName: "html" };

  public constructor() {
    this.page = createContext({
      document: { documentElement: this.root, body: this.body },
      addEventListener: (type: string, listener: (event: object) => void) => this.listeners.push([type, listener]),
      setTimeout: (action: () => void, wait: number) => this.timers.push([action, wait])
    });
    runInContext(Resources.layerWatchScript, this.page);
  }

  public ask(x: number, button: number = 0, count: number = 1): Promise<unknown> {
    return Promise.resolve(runInContext(Resources.formatLayerPressScript(JSON.stringify({ x, y: 30, button, count })), this.page));
  }

  public forget(): void {
    runInContext(Resources.layerForgetScript, this.page);
  }

  public point(type: string, target: string, x: number, change: object = {}): void {
    this.dispatch(type, target, x, { pointerType: "mouse", buttons: 1, ...change });
  }

  public press(target: string, x: number, change: object = {}): void {
    this.dispatch("mousedown", target, x, { detail: 1, ...change });
  }

  public finishTask(): void {
    this.run(0);
  }

  public age(): void {
    this.run(5000);
  }

  private run(time: number): void {
    for (const [action, wait] of this.timers.splice(0))
      if (wait <= time)
        action();
      else
        this.timers.push([action, wait]);
  }

  private dispatch(type: string, target: string, x: number, change: object): void {
    const targets = new Map<string, object>([["page", this.root], ["body", this.body], ["root", { localName: "div", parentNode: this.body }], ["row", { localName: "div", parentNode: this.root }]]);
    const event = { type, isTrusted: true, clientX: x, clientY: 30, button: 0, shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, target: targets.get(target), ...change };
    for (const [name, listener] of this.listeners)
      if (name === type)
        listener(event);
  }
}
