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

  private readonly waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  private page: PromiseWithResolvers<void> = Promise.withResolvers();
  private last: Promise<void> = Promise.resolve();

  public constructor(waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>) {
    this.waitAsync = waitAsync;
  }

  public static hearAsync(guest: IWebViewContents, session?: string): Promise<unknown> {
    return guest.debugger.sendCommand(Resources.addScriptMethod,
      { [Resources.sourceField]: Resources.historyScript, [Resources.worldNameField]: Resources.historyWorld, [Resources.runImmediatelyField]: true }, session);
  }

  public leavePage(): void {
    this.page.resolve();
    this.page = Promise.withResolvers();
  }

  public isForPaneAsync(guest: IWebViewContents, sessions: readonly (string | undefined)[], press: string): Promise<boolean> {
    const page = this.page.promise;
    const answer = Promise.withResolvers<boolean>();
    this.last = this.last.then(() => this.askAsync(guest, sessions, press, page, answer));
    return answer.promise;
  }

  private async askAsync(guest: IWebViewContents, sessions: readonly (string | undefined)[], press: string, page: Promise<void>, answer: PromiseWithResolvers<boolean>): Promise<void> {
    if (page !== this.page.promise) {
      answer.resolve(false);
      return;
    }
    const heard = Promise.withResolvers<string | null>();
    const asked = new Map<string, string | undefined>();
    const taken = new Set<string>();
    const limit = new AbortController();
    const late = this.waitAsync(Resources.historyPressLimit, limit.signal).catch(() => undefined);
    const askFrameAsync = async (frame: string, session: string | undefined): Promise<void> => {
      asked.set(frame, session);
      const isTaken = await WebViewHistoryPress.WORLD.evaluateAsync(guest, frame, Resources.formatTakeHistoryPress(press), session);
      if (isTaken === true)
        taken.add(frame);
      if (Object.isBoolean(isTaken))
        heard.resolve(frame);
    };
    const answers = Promise.all(sessions.map(async t => Promise.all((await WebViewFrameWorld.listFramesAsync(guest, t)).map(u => askFrameAsync(u, t)))));
    void Promise.race([answers, late, page]).then(() => heard.resolve(null));
    const frame = await heard.promise;
    answer.resolve(page === this.page.promise && (Object.isNull(frame) || !taken.has(frame)));
    if (!Object.isNull(frame)) {
      const others = [...asked].filter(([id]) => id !== frame);
      const released = Promise.all(others.map(([id, session]) => WebViewHistoryPress.WORLD.evaluateAsync(guest, id, Resources.formatReleaseHistoryPress(press), session)));
      await Promise.race([released, late, page]);
    }
    limit.abort();
  }
}
