/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWebViewMouseEvent } from "@noldova/desktop.electron";

import type { IWebViewPressTarget } from "../../src/interfaces/i-web-view-press-target.js";
import type { IWebViewSentInput } from "../../src/interfaces/i-web-view-sent-input.js";

export class FakePressTarget implements IWebViewPressTarget {
  private readonly sent: string[];

  public readonly contentsId: number | null;
  public readonly sources: (IWebViewSentInput | null)[] = [];

  public ending: Promise<void> = Promise.resolve();

  public constructor(contentsId: number | null, sent: string[]) {
    this.contentsId = contentsId;
    this.sent = sent;
  }

  public sendMouseAsync(event: IWebViewMouseEvent, source: IWebViewSentInput | null): Promise<void> {
    this.sources.push(source);
    this.sent.push(`${event.type} ${event.x},${event.y} ${event.button} ${event.clickCount} ${event.modifiers.join("+")}`);
    return this.ending;
  }
}
