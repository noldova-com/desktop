/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";

import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import { WebViewHistoryAsk } from "../models/web-view-history-ask.js";
import { Resources } from "../resources.js";

export class WebViewHistoryPress {
  private readonly waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  private readonly now: () => number;
  private asks: readonly WebViewHistoryAsk[] = [];

  public constructor(waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>, now: () => number) {
    this.waitAsync = waitAsync;
    this.now = now;
  }

  public static hearAsync(guest: IWebViewContents, session?: string): Promise<unknown> {
    return Promise.all([
      guest.debugger.sendCommand(Resources.addBindingMethod, Resources.historyBindingParams, session),
      guest.debugger.sendCommand(Resources.addScriptMethod,
        { [Resources.sourceField]: Resources.historyScript, [Resources.worldNameField]: Resources.historyWorld, [Resources.runImmediatelyField]: true }, session)
    ]);
  }

  public static hearFrameAsync(guest: IWebViewContents, frame: string, session?: string): Promise<unknown> {
    return Promise.all([
      guest.debugger.sendCommand(Resources.createIsolatedWorldMethod, { [Resources.frameIdField]: frame, [Resources.worldNameField]: Resources.historyWorld }, session),
      guest.debugger.sendCommand(Resources.removeBindingMethod, { [Resources.nameField]: Resources.historyBinding }, session),
      guest.debugger.sendCommand(Resources.addBindingMethod, Resources.historyBindingParams, session)
    ]);
  }

  public note(press: string): WebViewHistoryAsk {
    const ask = new WebViewHistoryAsk(press, this.now());
    this.asks = [...this.asks.slice(1 - Resources.historyPressCount), ask];
    return ask;
  }

  public leavePage(): void {
    for (const ask of this.asks)
      ask.settle(false);
  }

  public async isForPaneAsync(guest: IWebViewContents, sessions: readonly (string | undefined)[], press: string): Promise<boolean> {
    const ask = this.note(press);
    const limit = new AbortController();
    const late = this.waitAsync(Resources.historyPressLimit, limit.signal).catch(() => undefined);
    void Promise.race([late, this.hearOutAsync(guest, sessions, limit.signal)]).then(() => ask.settle(true));
    const isForPane = await ask.isForPane;
    limit.abort();
    return isForPane;
  }

  public receive(method: string, params: unknown): boolean {
    if (method !== Resources.bindingCalledEvent)
      return false;
    const call = JsonReader.fromValue(params);
    if (call.readString(Resources.nameField) !== Resources.historyBinding)
      return false;
    const report = JsonReader.parse(call.readString(Resources.payloadField));
    const press = report.readString(Resources.pressField);
    const madeAt = this.now() - report.readNumber(Resources.ageField);
    const [nearest] = this.asks.filter(t => t.press === press).toSorted((a, b) => Math.abs(a.at - madeAt) - Math.abs(b.at - madeAt));
    this.asks = this.asks.filter(t => t !== nearest);
    nearest?.settle(!report.readBoolean(Resources.isTakenField));
    return true;
  }

  private async hearOutAsync(guest: IWebViewContents, sessions: readonly (string | undefined)[], ended: AbortSignal): Promise<void> {
    await Promise.all(sessions.map(t => guest.debugger.sendCommand(Resources.getFrameTreeMethod, {}, t).catch(() => null)));
    if (!ended.aborted)
      await this.waitAsync(Resources.historyQuietTime, ended).catch(() => undefined);
  }
}
