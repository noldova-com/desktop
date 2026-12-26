/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Rectangle, WindowOpenHandlerResponse } from "electron";

import type { IWindowLayer } from "@noldova/desktop.electron";

export class FakeWindowLayer implements IWindowLayer {
  private released: () => void = () => undefined;

  public readonly opening: WindowOpenHandlerResponse = { action: "allow" };
  public readonly calls: string[] = [];

  public onReleased(listener: () => void): void {
    this.released = listener;
  }

  public show(bounds: Rectangle): void {
    this.calls.push(`show ${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}`);
  }

  public hide(): void {
    this.calls.push("hide");
  }

  public focus(): void {
    this.calls.push("focus");
  }

  public close(): void {
    this.calls.push("close");
  }

  public release(): void {
    this.released();
  }
}
