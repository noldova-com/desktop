/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWebViewMouseEvent } from "../interfaces/i-web-view-mouse-event.js";

export class LayerPressStep {
  private readonly event: IWebViewMouseEvent;
  private readonly heardKeys: IWebViewMouseEvent["modifiers"];

  public constructor(event: IWebViewMouseEvent, heardKeys: IWebViewMouseEvent["modifiers"]) {
    this.event = event;
    this.heardKeys = heardKeys;
  }

  public hasHeardNoKeySince(first: LayerPressStep): boolean {
    return this.heardKeys === first.heardKeys;
  }

  public toEvent(button: IWebViewMouseEvent["button"], keysAtStart: IWebViewMouseEvent["modifiers"] | null): IWebViewMouseEvent {
    return { ...this.event, button, modifiers: [...keysAtStart ?? this.heardKeys, ...this.event.modifiers] };
  }
}
