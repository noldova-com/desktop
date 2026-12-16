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
import { WebViewPrintJudge } from "../models/web-view-print-judge.js";
import { Resources } from "../resources.js";
import { WebViewSite } from "./web-view-site.js";

export class WebViewPrintGuard {
  private readonly view: string;
  private readonly key: string;
  private readonly waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  private readonly log: (text: string) => void;
  private readonly judges: Map<string | null, WebViewPrintJudge> = new Map();
  private guest: IWebViewContents | null = null;
  private isControlled: boolean = false;

  public constructor(view: string, key: string, waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>, log: (text: string) => void) {
    this.view = view;
    this.key = key;
    this.waitAsync = waitAsync;
    this.log = log;
  }

  public start(guest: IWebViewContents): void {
    this.reset();
    this.guest = guest;
    this.install(guest, new WebViewPrintJudge(), null);
  }

  public startFrame(guest: IWebViewContents, session: string, page: string): void {
    if (this.guest === guest)
      this.install(guest, new WebViewPrintJudge(WebViewSite.hostOf(page), WebViewSite.suffixOf(page)), session);
  }

  public endFrame(session: string): void {
    this.judges.delete(session);
  }

  public keepFromAgents(session: string): void {
    const judge = this.judges.get(session);
    if (!Object.isUndefined(judge))
      judge.hasRunUnconfirmed = true;
  }

  public get isAgents(): boolean {
    return this.isControlled;
  }

  public reset(): void {
    this.guest = null;
    this.judges.clear();
  }

  public async setControlledAsync(isControlled: boolean): Promise<boolean> {
    const guest = this.guest;
    if (this.isControlled !== isControlled)
      this.mark(isControlled);
    if (Object.isNull(guest))
      return true;
    const asked = [...this.judges.values()];
    await this.settleJudgesAsync(asked);
    if (!isControlled)
      return true;
    const kept = [...this.judges.values()];
    const isHeld = this.guest === guest && this.isControlled && asked.filter(t => kept.includes(t)).every(t => t.isInPlace && !t.hasRunUnconfirmed);
    if (!isHeld && this.isControlled)
      this.mark(false);
    return isHeld;
  }

  public async settleAsync(guest: IWebViewContents): Promise<void> {
    if (this.guest === guest)
      await this.settleJudgesAsync([...this.judges.values()]);
  }

  private mark(isControlled: boolean): void {
    this.isControlled = isControlled;
    const guest = this.guest;
    if (Object.isNull(guest))
      return;
    for (const [session, judge] of this.judges)
      this.renew(guest, judge, session);
  }

  private async settleJudgesAsync(judges: readonly WebViewPrintJudge[]): Promise<void> {
    const abort = new AbortController();
    const late = this.waitAsync(Resources.webViewPrintTimeout, abort.signal).then(() => this.noteLate(judges), () => undefined);
    await Promise.race([Promise.all(judges.map(t => t.script)), late]);
    abort.abort();
  }

  public async isInPlaceAsync(guest: IWebViewContents, session: string | null = null): Promise<boolean> {
    const judge = this.judges.get(session);
    if (this.guest !== guest || Object.isUndefined(judge))
      return false;
    if (!judge.isInPlace && !judge.isLate)
      await this.settleJudgesAsync([judge]);
    return judge.isInPlace;
  }

  public static withoutDialogs(headers: Readonly<Record<string, string[]>>): Record<string, string[]> {
    const name = Object.keys(headers).find(t => t.toLowerCase() === Resources.contentPolicyHeader) ?? Resources.contentPolicyHeader;
    return { ...headers, [name]: [...headers[name] ?? [], Resources.noDialogsPolicy] };
  }

  private install(guest: IWebViewContents, judge: WebViewPrintJudge, session: string | null): void {
    this.judges.set(session, judge);
    judge.wrapper = this.addAsync(guest, session, { [Resources.sourceField]: Resources.formatPrintWrapScript(this.key), [Resources.runImmediatelyField]: true });
    this.renew(guest, judge, session);
  }

  private renew(guest: IWebViewContents, judge: WebViewPrintJudge, session: string | null): void {
    const added = this.addAsync(guest, session, {
      [Resources.sourceField]: Resources.formatPrintJudgeScript(this.key, this.isControlled, judge.host, judge.suffix),
      [Resources.worldNameField]: Resources.printWorld,
      [Resources.runImmediatelyField]: true
    });
    judge.added = added;
    judge.isInPlace = false;
    judge.isLate = false;
    judge.script = this.replaceAsync(guest, session, judge, judge.script, added);
  }

  private async replaceAsync(guest: IWebViewContents, session: string | null, judge: WebViewPrintJudge, earlier: Promise<string | null>, added: Promise<string | null | undefined>): Promise<string | null> {
    const [before, after, wrapper] = await Promise.all([earlier, added, judge.wrapper]);
    if (judge.added === added)
      judge.isInPlace = !Object.isUndefined(after) && !Object.isUndefined(wrapper);
    if (Object.isUndefined(after))
      return before;
    if (!Object.isNull(before))
      void guest.debugger.sendCommand(Resources.removeScriptMethod, { [Resources.identifierField]: before }, session ?? undefined).catch((error: unknown) => this.noteFailure(String(error)));
    return after;
  }

  private async addAsync(guest: IWebViewContents, session: string | null, params: object): Promise<string | null | undefined> {
    try {
      const reply = JsonReader.fromValue(await guest.debugger.sendCommand(Resources.addScriptMethod, params, session ?? undefined));
      return reply.hasField(Resources.identifierField) ? reply.readString(Resources.identifierField) : null;
    }
    catch (error) {
      if (!this.noteFailure(String(error)) && !Object.isNull(session))
        this.judges.delete(session);
      return undefined;
    }
  }

  private noteLate(judges: readonly WebViewPrintJudge[]): void {
    for (const judge of judges)
      judge.isLate = !judge.isInPlace;
    this.noteFailure(Resources.webViewEngineLate);
  }

  private noteFailure(reason: string): boolean {
    const isNoted = !Resources.goneFrameErrors.some(t => reason.includes(t));
    if (isNoted)
      this.log(Resources.formatWebViewPrintsNotHeld(this.view, reason));
    return isNoted;
  }
}
