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

  public static hearAsync(guest: IWebViewContents, script: string, session?: string): Promise<unknown> {
    return Promise.all([
      guest.debugger.sendCommand(Resources.addBindingMethod, Resources.historyBindingParams, session),
      guest.debugger.sendCommand(Resources.addScriptMethod,
        { [Resources.sourceField]: script, [Resources.worldNameField]: Resources.historyWorld, [Resources.runImmediatelyField]: true }, session)
    ]);
  }

  public static async hearFrameAsync(guest: IWebViewContents, frame: string, session?: string): Promise<unknown> {
    const [world] = await Promise.all([
      guest.debugger.sendCommand(Resources.createIsolatedWorldMethod, { [Resources.frameIdField]: frame, [Resources.worldNameField]: Resources.historyWorld }, session),
      guest.debugger.sendCommand(Resources.addBindingMethod, Resources.historyBindingParams, session)
    ]);
    return world;
  }

  public noteOther(press: string): void {
    this.add(press, true);
  }

  public leavePage(): void {
    for (const ask of this.asks)
      ask.settle(false);
  }

  public async isForPaneAsync(press: string): Promise<boolean> {
    const ask = this.add(press, false);
    const limit = new AbortController();
    void this.waitAsync(Resources.historyPressLimit, limit.signal).then(() => ask.settle(true), () => undefined);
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
    const isTaken = report.readBoolean(Resources.isTakenField);
    const open = this.findOpen(report.readString(Resources.pressField));
    if (open.some(t => t.isOther))
      return true;
    this.asks = this.asks.filter(t => t !== open[0]);
    for (const ask of isTaken ? open : open.slice(0, 1))
      ask.settle(!isTaken);
    return true;
  }

  private findOpen(press: string): readonly WebViewHistoryAsk[] {
    return this.asks.filter(t => t.press === press);
  }

  private add(press: string, isOther: boolean): WebViewHistoryAsk {
    const ask = new WebViewHistoryAsk(press, this.now(), isOther);
    this.asks = [...this.asks.filter(t => !t.isSettled || ask.at - t.at < Resources.historyPressMemory), ask];
    const open = this.findOpen(press);
    if (open.some(t => t.isOther))
      for (const each of open)
        each.settle(false);
    return ask;
  }
}
