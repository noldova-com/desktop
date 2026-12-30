/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Rectangle, WindowOpenHandlerResponse } from "electron";

import type { ILayerPressTarget, IWebViewMouseEvent, IWebViewPointerEvent, IWindowLayer } from "@noldova/desktop.electron";

export class FakeWindowLayer implements IWindowLayer {
  private released: () => void = () => undefined;
  private moused: (input: IWebViewPointerEvent) => void = () => undefined;

  public readonly opening: WindowOpenHandlerResponse = { action: "allow" };
  public readonly calls: string[] = [];
  public readonly under: string[] = [];
  public hasUnder: boolean = true;
  public secondPressTime: number = 0;

  public onMouse(listener: (input: IWebViewPointerEvent) => void): void {
    this.moused = listener;
  }

  public onReleased(listener: () => void): void {
    this.released = listener;
  }

  public findUnder(x: number, y: number): ILayerPressTarget | null {
    this.under.push(`find ${x} ${y}`);
    return !this.hasUnder ? null : {
      focus: () => this.under.push("focus"),
      sendMouse: (event: IWebViewMouseEvent) => this.under.push(`${event.type} ${event.x} ${event.y} ${event.button} ${event.clickCount} ${event.modifiers.join("+")}`)
    };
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

  public mouse(type: string, x: number, y: number, button: string = "left", clickCount: number = 1): void {
    this.moused({ type, x, y, button, clickCount });
    if (type === "mouseUp")
      this.released();
  }
}
