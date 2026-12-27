/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type JsonObject, JsonReader } from "@noldova/context.json";

import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import type { IWebViewFrameWorld } from "../interfaces/i-web-view-frame-world.js";
import type { IWebViewWheelTurn } from "../interfaces/i-web-view-wheel-turn.js";
import { Resources } from "../resources.js";
import { WebViewFrameRoom } from "./web-view-frame-room.js";

export class WebViewWheelZoom {
  private readonly view: string;
  private readonly turn: (turn: IWebViewWheelTurn) => void;
  private readonly log: (text: string) => void;
  private readonly room: WebViewFrameRoom = new WebViewFrameRoom();
  private isHeld: boolean = false;

  public constructor(view: string, turn: (turn: IWebViewWheelTurn) => void, log: (text: string) => void) {
    this.view = view;
    this.turn = turn;
    this.log = log;
  }

  public hold(guest: IWebViewContents | null, isHeld: boolean): void {
    this.isHeld = isHeld;
    if (Object.isNull(guest) || guest.isDestroyed())
      return;
    for (const frame of this.room.worlds)
      if (isHeld || !Object.isNull(frame.context))
        this.tell(guest, frame);
  }

  public reset(): void {
    this.room.reset();
  }

  public receive(guest: IWebViewContents, method: string, params: unknown, session: string): boolean {
    if (method === Resources.bindingCalledEvent) {
      const call = JsonReader.fromValue(params);
      const isWheel = call.readString(Resources.nameField) === Resources.wheelBinding;
      if (isWheel)
        this.turn(WebViewWheelZoom.read(JsonReader.parse(call.readString(Resources.payloadField))));
      return isWheel;
    }
    if (method === Resources.frameNavigatedEvent)
      this.noteShown(guest, JsonReader.fromValue(params), session);
    if (method === Resources.frameDetachedEvent)
      this.room.leave(JsonReader.fromValue(params).readString(Resources.frameIdField), session);
    if (method === Resources.detachedFromTargetEvent)
      this.room.endSession(JsonReader.fromValue(params).readString(Resources.sessionIdField));
    return false;
  }

  private noteShown(guest: IWebViewContents, params: JsonReader, session: string): void {
    const frame: JsonObject = params.hasField(Resources.frameField) ? params.readObject(Resources.frameField).toJson() : {};
    const id = frame[Resources.idField];
    const parent = frame[Resources.parentIdField];
    if (!Object.isString(id))
      return;
    const shown = this.room.show(id, Object.isString(parent) ? parent : null, session);
    if (this.isHeld)
      this.tell(guest, shown);
  }

  private tell(guest: IWebViewContents, frame: IWebViewFrameWorld): void {
    void this.tellAsync(guest, frame).catch((error: unknown) => this.noteUnheard(String(error)));
  }

  private async tellAsync(guest: IWebViewContents, frame: IWebViewFrameWorld): Promise<void> {
    const session = String.isNullOrWhitespace(frame.session) ? undefined : frame.session;
    const context = frame.context ?? await this.openWorldAsync(guest, frame, session);
    await guest.debugger.sendCommand(Resources.evaluateMethod, {
      [Resources.expressionField]: Resources.formatHoldWheel(this.isHeld),
      [Resources.contextIdField]: context,
      [Resources.silentField]: true
    }, session);
  }

  private async openWorldAsync(guest: IWebViewContents, frame: IWebViewFrameWorld, session: string | undefined): Promise<number> {
    const [world] = await Promise.all([
      guest.debugger.sendCommand(Resources.createIsolatedWorldMethod, { [Resources.frameIdField]: frame.id, [Resources.worldNameField]: Resources.wheelWorld }, session),
      guest.debugger.sendCommand(Resources.addBindingMethod, Resources.wheelBindingParams, session)
    ]);
    this.room.note(frame, world);
    return JsonReader.fromValue(world).readNumber(Resources.executionContextIdField);
  }

  private static read(report: JsonReader): IWebViewWheelTurn {
    return {
      down: report.readNumber(Resources.downField),
      notches: report.readNumber(Resources.notchesField),
      ratio: report.readNumber(Resources.ratioField),
      time: report.readNumber(Resources.timeField),
      busy: report.readNumber(Resources.busyField),
      isLate: report.readBoolean(Resources.isLateField),
      isNew: report.readBoolean(Resources.isNewField)
    };
  }

  private noteUnheard(reason: string): void {
    if (!Resources.goneWheelErrors.some(t => reason.includes(t)))
      this.log(Resources.formatWebViewWheelNotHeard(this.view, reason));
  }
}
