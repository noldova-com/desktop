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

  public constructor(view: string, log: (text: string) => void) {
    this.view = view;
    this.log = log;
  }

  public get isRefused(): boolean {
    return this.isFailed;
  }

  public add(guest: IWebViewContents, source: string): void {
    const script = new WebViewScript();
    this.script = script;
    this.isFailed = false;
    void guest.debugger.sendCommand(Resources.addScriptMethod, { [Resources.sourceField]: source }).then(reply => {
      const id: unknown = Object.isPlainObject(reply) ? Reflect.get(reply, Resources.identifierField) : null;
      if (!Object.isString(id))
        this.fail(script, Resources.scriptUnidentified);
      else if (script.isDropped)
        WebViewPageScript.remove(guest, id);
      else
        script.id = id;
    }, (error: unknown) => this.fail(script, String(error)));
  }

  public ensure(guest: IWebViewContents, source: string): void {
    if (Object.isNull(this.script) || this.isFailed)
      this.add(guest, source);
  }

  public forget(): void {
    this.script = null;
    this.isFailed = false;
  }

  public drop(guest: IWebViewContents): void {
    const script = this.script;
    this.forget();
    if (Object.isNull(script))
      return;
    script.isDropped = true;
    if (!Object.isNull(script.id))
      WebViewPageScript.remove(guest, script.id);
  }

  private fail(script: WebViewScript, reason: string): void {
    if (this.script === script)
      this.isFailed = true;
    this.log(Resources.formatWebViewScriptNotSet(this.view, reason));
  }

  private static remove(guest: IWebViewContents, id: string): void {
    void guest.debugger.sendCommand(Resources.removeScriptMethod, { [Resources.identifierField]: id }).catch(() => undefined);
  }
}
