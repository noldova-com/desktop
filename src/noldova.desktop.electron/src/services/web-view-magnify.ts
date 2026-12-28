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
import { Resources } from "../resources.js";

export class WebViewMagnify {
  private readonly view: string;
  private readonly isOffered: boolean;
  private readonly mayMagnify: () => boolean;
  private readonly log: (text: string) => void;
  private scaleValue: number = 1;

  public constructor(view: string, isOffered: boolean, mayMagnify: () => boolean, log: (text: string) => void) {
    this.view = view;
    this.isOffered = isOffered;
    this.mayMagnify = mayMagnify;
    this.log = log;
  }

  public get scale(): number {
    return this.scaleValue;
  }

  public async hearAsync(guest: IWebViewContents): Promise<void> {
    this.scaleValue = 1;
    if (!this.isOffered)
      return;
    guest.allowMagnify(Resources.magnifyMaximum);
    await Promise.all([
      guest.debugger.sendCommand(Resources.addBindingMethod, Resources.magnifyBindingParams),
      guest.debugger.sendCommand(Resources.addScriptMethod,
        { [Resources.sourceField]: Resources.magnifyScript, [Resources.worldNameField]: Resources.magnifyWorld, [Resources.runImmediatelyField]: true })
    ]);
  }

  public receive(guest: IWebViewContents, method: string, params: unknown, session: string): boolean {
    if (!this.isOffered || !String.isNullOrWhitespace(session))
      return false;
    if (method === Resources.frameNavigatedEvent)
      this.noteShown(guest, JsonReader.fromValue(params));
    if (method !== Resources.bindingCalledEvent)
      return false;
    const call = JsonReader.fromValue(params);
    if (call.readString(Resources.nameField) !== Resources.magnifyBinding)
      return false;
    if (this.mayMagnify())
      this.show(guest, JsonReader.parse(call.readString(Resources.payloadField)), call.readNumber(Resources.executionContextIdField));
    return true;
  }

  public reset(guest: IWebViewContents | null): void {
    if (this.scaleValue === 1 || Object.isNull(guest) || guest.isDestroyed())
      return;
    this.scaleValue = 1;
    this.send(guest, [[Resources.pageScaleMethod, { [Resources.pageScaleField]: 1 }]]);
  }

  private show(guest: IWebViewContents, place: JsonReader, context: number): void {
    this.scaleValue = place.readNumber(Resources.scaleField);
    this.send(guest, [
      [Resources.pageScaleMethod, { [Resources.pageScaleField]: this.scaleValue }],
      [Resources.evaluateMethod, {
        [Resources.expressionField]: Resources.formatPlaceView(place.readNumber(Resources.xField), place.readNumber(Resources.yField)),
        [Resources.contextIdField]: context,
        [Resources.silentField]: true
      }]
    ]);
  }

  private send(guest: IWebViewContents, commands: readonly (readonly [method: string, params: JsonObject])[]): void {
    void Promise.all(commands.map(([method, params]) => guest.debugger.sendCommand(method, params))).catch((error: unknown) => {
      const reason = String(error);
      if (!Resources.goneWheelErrors.some(t => reason.includes(t)))
        this.log(Resources.formatWebViewNotMagnified(this.view, reason));
    });
  }

  private noteShown(guest: IWebViewContents, params: JsonReader): void {
    if (!params.hasField(Resources.frameField) || params.readObject(Resources.frameField).hasField(Resources.parentIdField))
      return;
    this.scaleValue = 1;
    guest.allowMagnify(Resources.magnifyMaximum);
  }
}
