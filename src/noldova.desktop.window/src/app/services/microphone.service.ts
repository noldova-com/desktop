/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DestroyRef, DOCUMENT, ErrorHandler, Injectable, PendingTasks, type Signal, type WritableSignal, inject, signal } from "@angular/core";

import "@noldova/context.core";

import { Resources } from "../../resources.js";
import { MicrophoneState } from "../enums/microphone-state.js";
import type { IWindowMicrophone } from "../interfaces/i-window-microphone.js";
import { PreloadBridgeService } from "./preload-bridge.service.js";

@Injectable({ providedIn: "root" })
export class MicrophoneService implements IWindowMicrophone {
  private readonly bridge: PreloadBridgeService = inject(PreloadBridgeService);
  private readonly document: Document = inject(DOCUMENT);
  private readonly stateValue: WritableSignal<MicrophoneState> = signal(MicrophoneState.Unavailable);
  private readonly loudnessValue: WritableSignal<number> = signal(0);
  private hasEvent: boolean = false;
  private leaveButton: (() => void) | null = null;

  public readonly state: Signal<MicrophoneState> = this.stateValue.asReadonly();
  public readonly loudness: Signal<number> = this.loudnessValue.asReadonly();

  public constructor() {
    const errors = inject(ErrorHandler);
    const leave = inject(DestroyRef);
    leave.onDestroy(this.bridge.onMicrophoneState(t => {
      this.hasEvent = true;
      this.show(t);
    }));
    leave.onDestroy(this.bridge.onMicrophoneLevel(t => this.loudnessValue.set(t)));
    leave.onDestroy(() => this.leaveButton?.());
    void inject(PendingTasks).run(() => this.bridge.readMicrophoneAsync().then(t => {
      if (!this.hasEvent)
        this.show(t);
    }, (error: unknown) => errors.handleError(error)));
  }

  public placeButton(button: HTMLElement): () => void {
    this.leaveButton?.();
    const view = this.document.defaultView;
    const tell = (): void => {
      const { left, top, right, bottom } = button.getBoundingClientRect();
      const [x, y] = [Math.ceil(left), Math.ceil(top)];
      this.bridge.placeMicrophone({ x, y, width: Math.floor(right) - x, height: Math.floor(bottom) - y });
    };
    const sizes = new ResizeObserver(tell);
    for (let element: HTMLElement | null = button; !Object.isNull(element); element = element.parentElement)
      sizes.observe(element);
    button.addEventListener(Resources.pointerEnterEvent, tell);
    view?.addEventListener(Resources.scrollEvent, tell, { capture: true, passive: true });
    const leave = (): void => {
      if (this.leaveButton !== leave)
        return;
      this.leaveButton = null;
      sizes.disconnect();
      button.removeEventListener(Resources.pointerEnterEvent, tell);
      view?.removeEventListener(Resources.scrollEvent, tell, { capture: true });
      this.bridge.placeMicrophone(null);
    };
    this.leaveButton = leave;
    return leave;
  }

  public stop(): void {
    this.bridge.stopMicrophone();
  }

  private show(state: MicrophoneState): void {
    this.stateValue.set(state);
    if (state !== MicrophoneState.Listening)
      this.loudnessValue.set(0);
  }
}
