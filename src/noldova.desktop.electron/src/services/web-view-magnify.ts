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
import type { IWebViewMagnifyMove } from "../interfaces/i-web-view-magnify-move.js";
import type { IWebViewPlace } from "../interfaces/i-web-view-place.js";
import { Resources } from "../resources.js";

export class WebViewMagnify {
  private readonly view: string;
  private readonly isOffered: boolean;
  private readonly mayMagnify: () => boolean;
  private readonly log: (text: string) => void;
  private scaleValue: number = 1;
  private wanted: number = 1;
  private asked: number | null = null;
  private gesture: number = 0;
  private place: IWebViewPlace | null = null;
  private isHeld: boolean = false;

  public constructor(view: string, isOffered: boolean, mayMagnify: () => boolean, log: (text: string) => void) {
    this.view = view;
    this.isOffered = isOffered;
    this.mayMagnify = mayMagnify;
    this.log = log;
  }

  public get scale(): number {
    return this.scaleValue;
  }

  public begin(guest: IWebViewContents): void {
    this.scaleValue = 1;
    this.leave();
    if (this.isOffered)
      guest.allowMagnify(Resources.magnifyMaximum);
  }

  public receive(guest: IWebViewContents, method: string, params: unknown, session: string, findAsync: (move: IWebViewMagnifyMove) => Promise<IWebViewPlace | null>): boolean {
    if (method === Resources.frameNavigatedEvent && String.isNullOrWhitespace(session) && WebViewMagnify.isPage(JsonReader.fromValue(params)))
      this.begin(guest);
    const report = method === Resources.bindingCalledEvent ? WebViewMagnify.reportOf(JsonReader.fromValue(params)) : null;
    if (Object.isNull(report))
      return false;
    if (report.hasField(Resources.shownField)) {
      this.scaleValue = report.readNumber(Resources.shownField);
      return true;
    }
    const move = WebViewMagnify.read(JsonReader.fromValue(params), report, session);
    if (this.isOffered && this.mayMagnify())
      this.move(guest, move, findAsync);
    else
      this.leave();
    return true;
  }

  public end(guest: IWebViewContents | null): void {
    if (this.scaleValue === 1)
      this.leave();
    else
      this.reset(guest);
  }

  public reset(guest: IWebViewContents | null): void {
    if (!this.isOffered || Object.isNull(guest) || guest.isDestroyed())
      return;
    this.scaleValue = 1;
    this.leave();
    this.send(guest, [[Resources.pageScaleMethod, { [Resources.pageScaleField]: 1 }]]);
  }

  private move(guest: IWebViewContents, move: IWebViewMagnifyMove, findAsync: (move: IWebViewMagnifyMove) => Promise<IWebViewPlace | null>): void {
    if (move.isNew) {
      this.scaleValue = move.scale ?? this.scaleValue;
      this.leave();
    }
    const dividedBy = guest.getZoomFactor() * (String.isNullOrWhitespace(move.session) ? move.scale ?? this.scaleValue : 1);
    this.wanted = Math.min(Math.max(this.wanted * Math.exp(-move.turn * dividedBy / Resources.magnifyDistance), 1), Resources.magnifyMaximum);
    if (move.isNew && move.isInner)
      this.find(guest, findAsync(move));
    else if (move.isNew)
      this.place = move;
    this.show(guest);
  }

  private find(guest: IWebViewContents, found: Promise<IWebViewPlace | null>): void {
    const { gesture } = this;
    void found.then(place => {
      if (gesture !== this.gesture || guest.isDestroyed())
        return;
      this.place = place;
      this.show(guest);
    }).catch((error: unknown) => this.noteFailure(String(error)));
  }

  private leave(): void {
    this.gesture += 1;
    this.wanted = this.scaleValue;
    this.asked = null;
    this.place = null;
    this.isHeld = false;
  }

  private show(guest: IWebViewContents): void {
    const { place } = this;
    if (Object.isNull(place) || this.wanted === (this.asked ?? this.scaleValue))
      return;
    const run = (expression: string): readonly [method: string, params: JsonObject] => [Resources.evaluateMethod,
      { [Resources.expressionField]: expression, [Resources.contextIdField]: place.context, [Resources.silentField]: true }];
    const held = this.isHeld ? [] : [run(Resources.formatHoldView(place.x, place.y))];
    this.isHeld = true;
    this.asked = this.wanted;
    this.scaleValue = this.wanted;
    this.send(guest, [...held, [Resources.pageScaleMethod, { [Resources.pageScaleField]: this.scaleValue }], run(Resources.formatPlaceView(this.scaleValue))]);
  }

  private send(guest: IWebViewContents, commands: readonly (readonly [method: string, params: JsonObject])[]): void {
    void Promise.all(commands.map(([method, params]) => guest.debugger.sendCommand(method, params))).catch((error: unknown) => this.noteFailure(String(error)));
  }

  private noteFailure(reason: string): void {
    if (!Resources.goneVideoErrors.some(t => reason.includes(t)))
      this.log(Resources.formatWebViewNotMagnified(this.view, reason));
  }

  private static isPage(params: JsonReader): boolean {
    return params.hasField(Resources.frameField) && !params.readObject(Resources.frameField).hasField(Resources.parentIdField);
  }

  private static reportOf(call: JsonReader): JsonReader | null {
    if (call.readString(Resources.nameField) !== Resources.historyBinding)
      return null;
    const report = JsonReader.parse(call.readString(Resources.payloadField));
    return report.hasField(Resources.turnField) || report.hasField(Resources.shownField) ? report : null;
  }

  private static read(call: JsonReader, report: JsonReader, session: string): IWebViewMagnifyMove {
    return {
      turn: report.readNumber(Resources.turnField),
      scale: report.hasField(Resources.scaleField) ? report.readNumber(Resources.scaleField) : null,
      x: report.readNumber(Resources.xField),
      y: report.readNumber(Resources.yField),
      isNew: report.readBoolean(Resources.isNewField),
      isInner: report.readBoolean(Resources.isInnerField),
      session,
      context: call.readNumber(Resources.executionContextIdField)
    };
  }
}
