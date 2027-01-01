/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonObject } from "@noldova/context.json";
import { WebViewEventKind } from "@noldova/desktop.protocol";

import { WebViewAppLinkKind } from "../enums/web-view-app-link-kind.js";
import type { IWebViewAppLinkShell } from "../interfaces/i-web-view-app-link-shell.js";
import { WebViewAppLink } from "../models/web-view-app-link.js";
import type { WebViewApp } from "../models/web-view-app.js";
import { Resources } from "../resources.js";
import { WebViewAppLinkPolicy } from "./web-view-app-link-policy.js";
import type { WebViewPressProof } from "./web-view-press-proof.js";

export class WebViewAppLinks {
  private readonly shell: IWebViewAppLinkShell;
  private readonly refuse: (reason: string, origin: string) => void;
  private readonly emit: (kind: WebViewEventKind, details: JsonObject) => void;
  private link: WebViewAppLink | null = null;
  private asked: number = 0;

  public constructor(shell: IWebViewAppLinkShell, refuse: (reason: string, origin: string) => void, emit: (kind: WebViewEventKind, details: JsonObject) => void) {
    this.shell = shell;
    this.refuse = refuse;
    this.emit = emit;
  }

  public async followAsync(address: string, origin: string, press: WebViewPressProof): Promise<boolean> {
    this.leave();
    const link = new WebViewAppLink(new URL(address).href, origin);
    this.link = link;
    const isSamePress = await press.takeLinkAsync();
    if (press.needsLink && Object.isNull(isSamePress))
      return false;
    const opensAtOnce = isSamePress === true && WebViewAppLinkPolicy.judge(link.address) === WebViewAppLinkKind.Opens;
    const app = await this.shell.findAppAsync(link.address);
    if (!link.isCurrent || !press.isRecent)
      return false;
    await this.finishAsync(link, app, opensAtOnce && press.isLast);
    return true;
  }

  public async answerAsync(question: string, isOpened: boolean): Promise<boolean> {
    const link = this.link;
    const asked = link?.takeAnswer(question) ?? null;
    if (Object.isNull(link) || Object.isNull(asked))
      return false;
    if (!isOpened) {
      this.leave();
      return true;
    }
    const app = await this.shell.findAppAsync(link.address);
    if (link.isCurrent)
      await this.finishAsync(link, app, app?.isSame(asked) === true);
    return true;
  }

  public leave(): void {
    const question = this.link?.end() ?? null;
    this.link = null;
    if (!Object.isNull(question))
      this.emit(WebViewEventKind.AppLinkSettled, { [Resources.idField]: question });
  }

  private async finishAsync(link: WebViewAppLink, app: WebViewApp | null, isOpened: boolean): Promise<void> {
    if (!Object.isNull(app) && !isOpened)
      return this.ask(link, app);
    this.leave();
    if (Object.isNull(app) || !await this.shell.openAsync(link.address))
      this.refuse(Resources.appMissingRequest, link.origin);
  }

  private ask(link: WebViewAppLink, app: WebViewApp): void {
    const question = String(this.asked += 1);
    link.ask(question, app);
    this.emit(WebViewEventKind.AppLinkRequested, {
      [Resources.idField]: question,
      [Resources.originField]: link.origin,
      [Resources.schemeField]: new URL(link.address).protocol.slice(0, -1),
      [Resources.appField]: app.name
    });
  }
}
