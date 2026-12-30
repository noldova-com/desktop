/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Rectangle, WindowOpenHandlerResponse } from "electron";

import "@noldova/context.core";
import type { ILayerPressTarget, IWebViewInput, IWebViewMouseEvent, IWebViewPointerEvent, IWindowLayer } from "@noldova/desktop.electron";

import { FakeLayerPressTarget } from "./fake-layer-press-target.fixture.js";

export class FakeWindowLayer implements IWindowLayer {
  private released: () => void = () => undefined;
  private moused: (input: IWebViewPointerEvent) => void = () => undefined;
  private keyed: (input: IWebViewInput) => void = () => undefined;

  public readonly opening: WindowOpenHandlerResponse = { action: "allow" };
  public readonly calls: string[] = [];
  public readonly under: string[] = [];
  public readonly asked: string[] = [];
  public readonly answers: PromiseWithResolvers<unknown>[] = [];
  public underName: string | null = "page";
  public holdsAnswers: boolean = false;
  public forgotten: number = 0;
  public secondPressTime: number = 0;

  public onMouse(listener: (input: IWebViewPointerEvent) => void): void {
    this.moused = listener;
  }

  public onKey(listener: (input: IWebViewInput) => void): void {
    this.keyed = listener;
  }

  public onReleased(listener: () => void): void {
    this.released = listener;
  }

  public findUnder(x: number, y: number): ILayerPressTarget | null {
    const name = this.underName;
    return Object.isNull(name) ? null : new FakeLayerPressTarget(name, `${x} ${y}`, this.under);
  }

  public readPressAsync(press: IWebViewMouseEvent): Promise<unknown> {
    const answer = Promise.withResolvers<unknown>();
    this.answers.push(answer);
    this.asked.push(`${press.x} ${press.y} ${press.button} ${press.clickCount}`);
    if (!this.holdsAnswers)
      answer.resolve({ isEmpty: false, modifiers: [] });
    return answer.promise;
  }

  public forgetPresses(): void {
    this.forgotten += 1;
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

  public key(type: string, key: string, shift: boolean): void {
    this.keyed({ type, key, code: key, isAutoRepeat: false, shift, control: false, alt: false, meta: false });
  }

  public mouse(type: string, x: number, y: number, button: string = "left", clickCount: number = 1): void {
    this.moused({ type, x, y, button, clickCount });
    if (type === "mouseUp")
      this.released();
  }
}
