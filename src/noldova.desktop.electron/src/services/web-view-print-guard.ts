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
import { WebViewPrintAsk } from "../models/web-view-print-ask.js";
import { WebViewPrintJudge } from "../models/web-view-print-judge.js";
import { Resources } from "../resources.js";
import { WebViewContentPolicy } from "./web-view-content-policy.js";
import { WebViewSite } from "./web-view-site.js";

export class WebViewPrintGuard {
  private readonly view: string;
  private readonly key: string;
  private readonly waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  private readonly log: (text: string) => void;
  private readonly hidesPasskeys: boolean;
  private readonly hasVideoButton: boolean;
  private readonly judges: Map<string | null, WebViewPrintJudge> = new Map();
  private readonly popUps: Set<WebViewPrintGuard> = new Set();
  private guest: IWebViewContents | null = null;
  private keysTaken: Promise<void> = Promise.resolve();
  private areKeysTaken: boolean = false;
  private isControlled: boolean = false;
  private leaving: number | null = null;
  private left: PromiseWithResolvers<void> = Promise.withResolvers<void>();

  public constructor(view: string, key: string, waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>, log: (text: string) => void,
    hidesPasskeys: boolean, hasVideoButton: boolean = false) {
    this.view = view;
    this.key = key;
    this.waitAsync = waitAsync;
    this.log = log;
    this.hidesPasskeys = hidesPasskeys;
    this.hasVideoButton = hasVideoButton;
  }

  public start(guest: IWebViewContents): void {
    this.reset();
    this.guest = guest;
    this.install(guest, new WebViewPrintJudge(), null);
    if (this.isControlled)
      this.keysTaken = this.takeKeysAsync(guest, true);
  }

  public openPopUp(view: string, key: string): WebViewPrintGuard {
    const popUp = new WebViewPrintGuard(view, key, this.waitAsync, this.log, this.hidesPasskeys);
    popUp.isControlled = this.isControlled;
    this.popUps.add(popUp);
    return popUp;
  }

  public closePopUp(popUp: WebViewPrintGuard): void {
    this.popUps.delete(popUp);
  }

  public startFrame(guest: IWebViewContents, session: string, page: string, isInPdf: boolean = false): void {
    if (this.guest === guest)
      this.install(guest, new WebViewPrintJudge(WebViewSite.hostOf(page), WebViewSite.suffixOf(page), isInPdf), session);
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

  public get isOwed(): boolean {
    return this.judges.get(null)?.isOwed === true;
  }

  public noteLeave(request: number): void {
    this.leaving = request;
    this.left.resolve();
  }

  public endLeave(request: number | null = null): void {
    if (Object.isNull(this.leaving) || !Object.isNull(request) && this.leaving !== request)
      return;
    this.leaving = null;
    this.left = Promise.withResolvers<void>();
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
    const asked = [...this.judges.values()].filter(t => !t.isInPdf);
    const pages = [this, ...this.popUps];
    await this.settleJudgesAsync(asked, this.judges.get(null), pages.map(t => t.keysTaken));
    if (!isControlled)
      return true;
    const kept = [...this.judges.values()];
    const isHeld = pages.every(t => t.areKeysTaken || Object.isNull(t.guest)) && this.guest === guest && this.isControlled && asked.filter(t => kept.includes(t)).every(t => (t.isInPlace || t.isOwed) && !t.hasRunUnconfirmed);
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
    for (const popUp of this.popUps)
      popUp.mark(isControlled);
    const guest = this.guest;
    if (Object.isNull(guest))
      return;
    this.keysTaken = this.takeKeysAsync(guest, isControlled);
    for (const [session, judge] of [...this.judges].filter(([, t]) => !t.isInPdf))
      this.renew(guest, judge, session);
  }

  private async takeKeysAsync(guest: IWebViewContents, isControlled: boolean): Promise<void> {
    this.areKeysTaken = false;
    try {
      await guest.debugger.sendCommand(isControlled ? Resources.takeKeysMethod : Resources.leaveKeysMethod, {});
      if (this.guest === guest && this.isControlled === isControlled)
        this.areKeysTaken = isControlled;
    }
    catch (error) {
      this.noteFailure(String(error));
    }
  }

  private async settleJudgesAsync(judges: readonly WebViewPrintJudge[], page?: WebViewPrintJudge, keys: readonly Promise<void>[] = []): Promise<void> {
    const abort = new AbortController();
    const late = this.waitAsync(Resources.webViewPrintTimeout, abort.signal).then(() => this.noteLate(judges), () => undefined);
    await Promise.race([Promise.all([...keys, ...judges.map(t => t === page ? this.settlePageAsync(t) : t.script)]), late]);
    abort.abort();
  }

  private async settlePageAsync(judge: WebViewPrintJudge): Promise<void> {
    if (judge.isInPlace)
      return;
    const added = judge.added;
    await Promise.race([judge.script, this.left.promise.then(() => {
      if (judge.added === added)
        judge.isOwed = this.isControlled && !judge.isInPlace;
    })]);
  }

  public async coversNextPageAsync(guest: IWebViewContents): Promise<boolean> {
    const judge = this.judges.get(null);
    if (this.guest !== guest || Object.isUndefined(judge))
      return false;
    if (judge.isInPlace || !this.isControlled && judge.hasEarlier)
      return true;
    return !judge.isHeldBack && !judge.isOwed && await this.isInPlaceAsync(guest);
  }

  public async isInPlaceAsync(guest: IWebViewContents, session: string | null = null): Promise<boolean> {
    const judge = this.judges.get(session);
    if (this.guest !== guest || Object.isUndefined(judge))
      return false;
    if (!judge.isInPlace && !judge.isLate)
      await this.settleJudgesAsync([judge]);
    return judge.isInPlace;
  }

  public async isAnsweredAsync(answer: Promise<unknown>): Promise<boolean> {
    const abort = new AbortController();
    const late = this.waitAsync(Resources.webViewPrintTimeout, abort.signal).then(() => false, () => true);
    try {
      return await Promise.race([answer.then(() => true), late]);
    }
    finally {
      abort.abort();
    }
  }

  public static withoutDialogs(headers: Readonly<Record<string, string[]>>): Record<string, string[]> {
    return WebViewContentPolicy.add(headers, Resources.noDialogsPolicy);
  }

  private install(guest: IWebViewContents, judge: WebViewPrintJudge, session: string | null): void {
    this.judges.set(session, judge);
    judge.wrapper = this.addAsync(guest, judge, Resources.printWrapperName, session, { [Resources.sourceField]: Resources.formatPrintWrapScript(this.key, this.hidesPasskeys), [Resources.runImmediatelyField]: true });
    this.renew(guest, judge, session);
  }

  private renew(guest: IWebViewContents, judge: WebViewPrintJudge, session: string | null): void {
    const added = this.addAsync(guest, judge, Resources.printRuleName, session, {
      [Resources.sourceField]: Resources.formatPrintJudgeScript(this.key, this.isControlled, judge.host, judge.suffix, this.hidesPasskeys, this.hasVideoButton),
      [Resources.worldNameField]: Resources.printWorld,
      [Resources.runImmediatelyField]: true
    });
    judge.added = added;
    judge.isInPlace = false;
    judge.isLate = false;
    judge.isOwed = false;
    judge.isHeldBack = Object.isNull(session) && !Object.isNull(this.leaving);
    judge.script = this.replaceAsync(guest, session, judge, judge.script, added);
  }

  private async replaceAsync(guest: IWebViewContents, session: string | null, judge: WebViewPrintJudge, earlier: Promise<string | null>, added: Promise<string | null | undefined>): Promise<string | null> {
    const [before, after, wrapper] = await Promise.all([earlier, added, judge.wrapper]);
    const isTaken = !Object.isUndefined(after) && !Object.isUndefined(wrapper);
    judge.hasEarlier ||= isTaken;
    if (judge.added === added) {
      judge.isInPlace = isTaken;
      judge.isOwed &&= !isTaken;
    }
    if (Object.isUndefined(after))
      return before;
    if (!Object.isNull(before))
      void guest.debugger.sendCommand(Resources.removeScriptMethod, { [Resources.identifierField]: before }, session ?? undefined).catch((error: unknown) => this.noteFailure(String(error)));
    return after;
  }

  private async addAsync(guest: IWebViewContents, judge: WebViewPrintJudge, name: string, session: string | null, params: object): Promise<string | null | undefined> {
    const ask = new WebViewPrintAsk(name, session, Date.now());
    judge.asks.add(ask);
    try {
      const reply = JsonReader.fromValue(await guest.debugger.sendCommand(Resources.addScriptMethod, params, session ?? undefined));
      if (ask.isLate)
        this.log(Resources.formatWebViewPrintAnswered(this.view, name, session, Date.now() - ask.askedAt));
      return reply.hasField(Resources.identifierField) ? reply.readString(Resources.identifierField) : null;
    }
    catch (error) {
      const reason = String(error);
      const isGone = !this.noteFailure(reason);
      if (isGone && ask.isLate)
        this.log(Resources.formatWebViewPrintGone(this.view, name, session, Date.now() - ask.askedAt, reason));
      if (isGone && !Object.isNull(session))
        this.judges.delete(session);
      return undefined;
    }
    finally {
      judge.asks.delete(ask);
    }
  }

  private noteLate(judges: readonly WebViewPrintJudge[]): void {
    const names: string[] = [];
    for (const judge of judges) {
      judge.isLate = !judge.isInPlace;
      for (const ask of judge.asks) {
        ask.isLate = true;
        names.push(Resources.formatWebViewPrintAsk(ask.name, ask.session, Date.now() - ask.askedAt));
      }
    }
    this.noteFailure(Resources.formatWebViewPrintsLate(names));
  }

  private noteFailure(reason: string): boolean {
    const isNoted = !Resources.goneFrameErrors.some(t => reason.includes(t));
    if (isNoted)
      this.log(Resources.formatWebViewPrintsNotHeld(this.view, reason));
    return isNoted;
  }
}
