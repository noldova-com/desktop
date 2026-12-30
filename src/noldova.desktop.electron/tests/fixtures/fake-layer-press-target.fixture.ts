/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ILayerPressTarget, IWebViewMouseEvent } from "@noldova/desktop.electron";

export class FakeLayerPressTarget implements ILayerPressTarget {
  private readonly name: string;
  private readonly point: string;
  private readonly sent: string[];

  public readonly isPage: boolean;

  public constructor(name: string, point: string, sent: string[]) {
    this.name = name;
    this.point = point;
    this.sent = sent;
    this.isPage = name === "page";
  }

  public isSameAs(other: ILayerPressTarget): boolean {
    return other instanceof FakeLayerPressTarget && other.name === this.name && other.point === this.point;
  }

  public focus(): void {
    this.sent.push(`focus ${this.name}`);
  }

  public sendMouse(event: IWebViewMouseEvent): void {
    this.sent.push(`${event.type.slice("mouse".length)} ${event.x} ${event.y} ${event.button} ${event.modifiers.join("+")}`);
  }
}
