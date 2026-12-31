/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonValue } from "@noldova/context.json";
import { MicrophoneEvent, MicrophoneEventKind, MicrophoneReceiverLost, ShellEvents, ShellMethods } from "@noldova/desktop.protocol";

import { MicrophoneEnd } from "../enums/microphone-end.js";
import { MicrophoneState } from "../enums/microphone-state.js";
import type { IMicrophoneHost } from "../interfaces/i-microphone-host.js";
import { MicrophoneAttempt } from "../models/microphone-attempt.js";
import { MicrophonePlace } from "../models/microphone-place.js";
import type { WindowRegistry } from "../models/window-registry.js";
import { Resources } from "../resources.js";
import { MicrophoneButton } from "./microphone-button.js";
import type { OpenWindow } from "./open-window.js";
import type { RuntimeCaller } from "./runtime-caller.js";

export class MicrophoneControl {
  private readonly host: IMicrophoneHost;
  private readonly windows: WindowRegistry;
  private readonly runtime: RuntimeCaller;
  private readonly isAllowed: () => boolean;
  private readonly log: (text: string) => void;
  private readonly now: () => number;
  private readonly buttons: Map<OpenWindow, MicrophoneButton> = new Map();
  private current: MicrophoneAttempt | null = null;
  private state: MicrophoneState = MicrophoneState.Off;
  private attempts: number = 0;

  public constructor(host: IMicrophoneHost, windows: WindowRegistry, runtime: RuntimeCaller, isAllowed: () => boolean, log: (text: string) => void,
    now: () => number = () => performance.now()) {
    this.host = host;
    this.windows = windows;
    this.runtime = runtime;
    this.isAllowed = isAllowed;
    this.log = log;
    this.now = now;
  }

  public follow(open: OpenWindow): void {
    const { window } = open;
    const button = new MicrophoneButton(window, this.now, () => this.canStart(open), () => void this.startAsync(open));
    this.buttons.set(open, button);
    window.webContents.on(Resources.beforeMouseEvent, (_event, input) => button.note(input));
    window.webContents.on(Resources.inputEvent, (_event, input) => {
      if (Resources.touchTypes.includes(input.type))
        button.settleAgain();
      else if (!Resources.heldMouseTypes.some(t => t === input.type))
        button.dropPress();
    });
    window.webContents.on(Resources.didStartNavigationEvent, t => {
      if (t.isMainFrame && !t.isSameDocument)
        this.leavePage(open);
    });
    window.webContents.on(Resources.renderProcessGoneEvent, () => this.leavePage(open));
    window.on(Resources.moveEvent, () => button.settleAgain());
    window.on(Resources.resizeEvent, () => button.settleAgain());
    window.on(Resources.blurEvent, () => this.leaveWindow(open));
    window.on(Resources.hideEvent, () => this.leaveWindow(open));
    window.on(Resources.minimizeEvent, () => this.leaveWindow(open));
    window.once(Resources.closedEvent, () => {
      this.buttons.delete(open);
      this.endFrom(open, MicrophoneEnd.WindowLeft);
    });
  }

  public tellPlace(open: OpenWindow, place: unknown): void {
    const button = this.buttons.get(open);
    try {
      button?.tell(Object.isNull(place) ? null : MicrophonePlace.fromJson(place));
    }
    catch (error) {
      button?.tell(null);
      this.log(Resources.formatMicrophonePlaceInvalid(String(error)));
    }
  }

  public readState(open: OpenWindow): string {
    return this.stateFor(open);
  }

  public loseReceiver(payload: JsonValue): void {
    try {
      const { attempt } = MicrophoneReceiverLost.fromJson(payload);
      if (this.current?.id === attempt)
        this.end(MicrophoneEnd.ReceiverLost);
    }
    catch (error) {
      this.log(Resources.formatEventNotForwarded(ShellEvents.microphoneReceiverLost.text, String(error)));
    }
  }

  public end(reason: MicrophoneEnd): void {
    this.dropPresses();
    const attempt = this.current;
    if (Object.isNull(attempt))
      return;
    this.current = null;
    attempt.release();
    this.log(Resources.formatMicrophoneEnded(reason));
    void this.tellReceiverAsync(attempt, MicrophoneEventKind.Ended);
    this.show(MicrophoneState.Off);
  }

  private async startAsync(open: OpenWindow): Promise<void> {
    if (!this.canStart(open))
      return;
    this.dropPresses();
    const attempt = new MicrophoneAttempt(++this.attempts, open, this.runtime.pinned());
    this.current = attempt;
    this.show(MicrophoneState.Starting);
    attempt.limit = setTimeout(() => this.endAttempt(attempt, MicrophoneEnd.TimeOver), Resources.microphoneTimeLimit);
    if (!await this.tellReceiverAsync(attempt, MicrophoneEventKind.Started)) {
      this.endAttempt(attempt, MicrophoneEnd.ReceiverLost);
      return;
    }
    if (this.current !== attempt)
      return;
    if (!this.isAllowed() || !MicrophoneControl.isInFront(open)) {
      this.end(this.isAllowed() ? MicrophoneEnd.WindowLeft : MicrophoneEnd.Stopped);
      return;
    }
    try {
      attempt.capture = this.host.open({
        onOpened: () => {
          if (this.current === attempt)
            this.show(MicrophoneState.Listening);
        },
        onSound: t => this.pass(attempt, t),
        onFailed: t => this.fail(attempt, t)
      });
    }
    catch (error) {
      this.fail(attempt, String(error));
    }
  }

  private canStart(open: OpenWindow): boolean {
    return Object.isNull(this.current) && this.isAllowed() && MicrophoneControl.isInFront(open);
  }

  private dropPresses(): void {
    for (const button of this.buttons.values())
      button.dropPress();
  }

  private fail(attempt: MicrophoneAttempt, reason: string): void {
    if (this.current !== attempt)
      return;
    this.log(Resources.formatMicrophoneFailed(reason));
    this.end(MicrophoneEnd.Failed);
  }

  private pass(attempt: MicrophoneAttempt, samples: Uint8Array): void {
    if (this.current !== attempt || samples.byteLength === 0)
      return;
    if (attempt.unanswered >= Resources.microphoneUnansweredLimit) {
      this.endAttempt(attempt, MicrophoneEnd.ReceiverLost);
      return;
    }
    attempt.unanswered++;
    this.windows.sendTo(attempt.windowId, Resources.microphoneLevelChannel, MicrophoneControl.loudnessOf(samples));
    void this.tellReceiverAsync(attempt, MicrophoneEventKind.Heard, Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength).toString(Resources.base64Encoding)).then(t => {
      attempt.unanswered--;
      if (!t)
        this.endAttempt(attempt, MicrophoneEnd.ReceiverLost);
    });
  }

  private async tellReceiverAsync(attempt: MicrophoneAttempt, kind: MicrophoneEventKind, samples: string = String.empty): Promise<boolean> {
    const response = await attempt.receiver.callAsync(ShellMethods.microphone, new MicrophoneEvent(kind, attempt.id, attempt.windowId, samples).toJson());
    return !response.hasFailed && response.payload === true;
  }

  private endAttempt(attempt: MicrophoneAttempt, reason: MicrophoneEnd): void {
    if (this.current === attempt)
      this.end(reason);
  }

  private endFrom(open: OpenWindow, reason: MicrophoneEnd): void {
    if (this.current?.open === open)
      this.end(reason);
  }

  private leaveWindow(open: OpenWindow): void {
    this.buttons.get(open)?.dropPress();
    this.endFrom(open, MicrophoneEnd.WindowLeft);
  }

  private leavePage(open: OpenWindow): void {
    this.buttons.get(open)?.tell(null);
    this.endFrom(open, MicrophoneEnd.PageLeft);
  }

  private show(state: MicrophoneState): void {
    this.state = state;
    for (const open of this.windows.all.filter(t => !t.window.isDestroyed() && !t.window.webContents.isCrashed()))
      this.windows.sendTo(open.window.webContents.id, Resources.microphoneStateChannel, this.stateFor(open));
  }

  private stateFor(open: OpenWindow): string {
    return Object.isNull(this.current) || this.current.open === open ? this.state : Resources.microphoneElsewhere;
  }

  private static isInFront({ window }: OpenWindow): boolean {
    return !window.isDestroyed() && window.isVisible() && !window.isMinimized() && window.isFocused();
  }

  private static loudnessOf(samples: Uint8Array): number {
    const view = new DataView(samples.buffer, samples.byteOffset, samples.byteLength);
    let sum = 0;
    const count = Math.floor(samples.byteLength / Resources.microphoneSampleBytes);
    for (let i = 0; i < count; i++)
      sum += (view.getInt16(i * Resources.microphoneSampleBytes, true) / Resources.microphoneLoudest) ** 2;
    return Math.sqrt(sum / Math.max(count, 1));
  }
}
