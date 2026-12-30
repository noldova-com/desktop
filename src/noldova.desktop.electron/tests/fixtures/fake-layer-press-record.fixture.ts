/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWebViewInput, IWebViewMouseEvent } from "@noldova/desktop.electron";

import type { ILayerPressRecord } from "../../src/interfaces/i-layer-press-record.js";

export class FakeLayerPressRecord implements ILayerPressRecord {
  public readonly passed: string[] = [];
  public time: number = 0;
  public keys: IWebViewMouseEvent["modifiers"] = [];

  public now(): number {
    return this.time;
  }

  public keysOf(): IWebViewMouseEvent["modifiers"] {
    return this.keys;
  }

  public noteWindowKey(_windowId: number, input: IWebViewInput): void {
    this.keys = input.shift ? ["shift"] : [];
  }

  public notePassedPress(windowId: number, event: IWebViewMouseEvent): void {
    this.passed.push(`${windowId} ${event.type}`);
  }
}
