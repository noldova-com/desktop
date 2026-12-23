/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import { WebViewScript } from "../models/web-view-script.js";
import { Resources } from "../resources.js";

export class WebViewPageScript {
  private readonly view: string;
  private readonly log: (text: string) => void;
  private script: WebViewScript | null = null;
  private isFailed: boolean = false;
  private dropped: Set<WebViewScript> = new Set();
  private leftovers: Map<string, WebViewScript> = new Map();

  public constructor(view: string, log: (text: string) => void) {
    this.view = view;
    this.log = log;
  }

  public get source(): string | null {
    return this.isFailed ? null : this.script?.source ?? null;
  }

  public get isRefused(): boolean {
    return this.isFailed;
  }

  public get hasLeftovers(): boolean {
    return this.leftovers.size > 0;
  }

  public get answers(): readonly Promise<void>[] {
    return this.unanswered.map(t => t.answered);
  }

  private get unanswered(): readonly WebViewScript[] {
    const script = this.script;
    return Object.isNull(script) || !Object.isNull(script.id) || this.isFailed ? [...this.dropped] : [...this.dropped, script];
  }

  public add(guest: IWebViewContents, source: string): void {
    const script = new WebViewScript(source);
    const dropped = this.dropped;
    this.script = script;
    this.isFailed = false;
    script.answered = guest.debugger.sendCommand(Resources.addScriptMethod, { [Resources.sourceField]: source }).then(reply => {
      const id: unknown = Object.isPlainObject(reply) ? Reflect.get(reply, Resources.identifierField) : null;
      if (!Object.isString(id)) {
        this.fail(script, Resources.scriptUnidentified);
        return;
      }
      script.id = id;
      dropped.delete(script);
      if (script.isDropped)
        this.remove(guest, script, id);
    }, (error: unknown) => {
      dropped.delete(script);
      this.fail(script, String(error));
    });
  }

  public ensure(guest: IWebViewContents, source: string): void {
    if (!this.isFailed && this.script?.source === source)
      return;
    this.drop(guest);
    if (!this.takeBack(source))
      this.add(guest, source);
  }

  public mayKeepAnother(source: string | null, isInPage: (source: string) => boolean): boolean {
    return [...this.leftovers.values(), ...this.unanswered.filter(t => t.source !== source)].some(t => isInPage(t.source));
  }

  public removeLeftovers(guest: IWebViewContents): void {
    const leftovers = [...this.leftovers];
    this.leftovers.clear();
    for (const [id, script] of leftovers)
      this.remove(guest, script, id);
  }

  public forget(): void {
    this.script = null;
    this.isFailed = false;
    this.dropped = new Set();
    this.leftovers = new Map();
  }

  public drop(guest: IWebViewContents): void {
    const script = this.script;
    const isFailed = this.isFailed;
    this.script = null;
    this.isFailed = false;
    if (Object.isNull(script) || isFailed)
      return;
    script.isDropped = true;
    if (Object.isNull(script.id))
      this.dropped.add(script);
    else
      this.remove(guest, script, script.id);
  }

  private takeBack(source: string): boolean {
    const script = [...this.dropped].find(t => t.source === source);
    if (Object.isUndefined(script))
      return false;
    this.dropped.delete(script);
    script.isDropped = false;
    this.script = script;
    return true;
  }

  private fail(script: WebViewScript, reason: string): void {
    if (this.script === script)
      this.isFailed = true;
    this.log(Resources.formatWebViewScriptNotSet(this.view, reason));
  }

  private remove(guest: IWebViewContents, script: WebViewScript, id: string): void {
    const leftovers = this.leftovers;
    void guest.debugger.sendCommand(Resources.removeScriptMethod, { [Resources.identifierField]: id }).catch((error: unknown) => {
      const reason = String(error);
      if (reason.includes(Resources.scriptNotFound))
        return;
      leftovers.set(id, script);
      if (!Resources.goneFrameErrors.some(t => reason.includes(t)))
        this.log(Resources.formatWebViewScriptNotRemoved(this.view, reason));
    });
  }
}
