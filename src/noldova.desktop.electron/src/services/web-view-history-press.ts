/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import { Resources } from "../resources.js";
import { WebViewFrameWorld } from "./web-view-frame-world.js";

export class WebViewHistoryPress {
  private static readonly WORLD: WebViewFrameWorld = new WebViewFrameWorld(Resources.historyWorld);

  public static hearAsync(guest: IWebViewContents, session?: string): Promise<unknown> {
    return guest.debugger.sendCommand(Resources.addScriptMethod,
      { [Resources.sourceField]: Resources.historyScript, [Resources.worldNameField]: Resources.historyWorld, [Resources.runImmediatelyField]: true }, session);
  }

  public static async isTakenByPageAsync(guest: IWebViewContents, sessions: readonly (string | undefined)[], press: string,
    waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>): Promise<boolean> {
    const heard = Promise.withResolvers<boolean>();
    const limit = new AbortController();
    void Promise.all(sessions.map(t => WebViewHistoryPress.askAsync(guest, press, t, heard.resolve))).then(() => heard.resolve(false));
    void waitAsync(Resources.historyPressLimit, limit.signal).then(() => heard.resolve(false), () => undefined);
    const isTaken = await heard.promise;
    limit.abort();
    return isTaken;
  }

  private static async askAsync(guest: IWebViewContents, press: string, session: string | undefined, hear: (isTaken: boolean) => void): Promise<void> {
    const frames = await WebViewFrameWorld.listFramesAsync(guest, session);
    await Promise.all(frames.map(t => WebViewHistoryPress.WORLD.evaluateAsync(guest, t, Resources.formatTakeHistoryPress(press), session).then(isTaken => {
      if (Object.isBoolean(isTaken))
        hear(isTaken);
    })));
  }
}
