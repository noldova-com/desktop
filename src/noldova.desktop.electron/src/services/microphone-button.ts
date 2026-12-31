/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IMainProcessWindow } from "../interfaces/i-main-process-window.js";
import type { IWebViewPointerEvent } from "../interfaces/i-web-view-pointer-event.js";
import type { MicrophonePlace } from "../models/microphone-place.js";
import { Resources } from "../resources.js";

export class MicrophoneButton {
  private readonly window: Pick<IMainProcessWindow, "getContentBounds" | "webContents">;
  private readonly now: () => number;
  private readonly canStart: () => boolean;
  private readonly onPress: () => void;
  private place: MicrophonePlace | null = null;
  private zoom: number = 1;
  private settledAt: number = 0;
  private isHeld: boolean = false;

  public constructor(window: Pick<IMainProcessWindow, "getContentBounds" | "webContents">, now: () => number, canStart: () => boolean, onPress: () => void) {
    this.window = window;
    this.now = now;
    this.canStart = canStart;
    this.onPress = onPress;
  }

  public tell(place: MicrophonePlace | null): void {
    this.followZoom();
    if (!Object.isNull(place) && this.place?.isSame(place) === true)
      return;
    this.place = place;
    this.settleAgain();
  }

  public settleAgain(): void {
    this.settledAt = this.now() + Resources.microphoneButtonSettleTime;
    this.dropPress();
  }

  public dropPress(): void {
    this.isHeld = false;
  }

  public note(input: IWebViewPointerEvent): void {
    this.followZoom();
    const isHeld = this.isHeld;
    const isLeftInside = input.button === Resources.mainMouseButton && this.isInside(input);
    this.isHeld = isLeftInside && (input.type === Resources.mouseDownType ? !isHeld && this.now() >= this.settledAt && this.canStart() : input.type === Resources.mouseMoveType && isHeld);
    if (isHeld && isLeftInside && input.type === Resources.mouseUpType)
      this.onPress();
  }

  private followZoom(): void {
    const zoom = this.window.webContents.getZoomFactor();
    if (zoom === this.zoom)
      return;
    this.zoom = zoom;
    this.settleAgain();
  }

  private isInside(input: IWebViewPointerEvent): boolean {
    const { width, height } = this.window.getContentBounds();
    const place = this.place?.scaled(this.zoom);
    return place?.isButtonIn(width, height) === true && place.contains(input.x, input.y);
  }
}
