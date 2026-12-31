/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonObject } from "@noldova/context.json";
import { WebViewEventKind, WebViewPermissionAnswer, WebViewPermissionSetting, WebViewSiteApp } from "@noldova/desktop.protocol";

import { WebViewAppLinkKind } from "../enums/web-view-app-link-kind.js";
import type { IWebViewAppLinkShell } from "../interfaces/i-web-view-app-link-shell.js";
import type { IWebViewAppLinkState } from "../interfaces/i-web-view-app-link-state.js";
import { WebViewAppLinkQuestion } from "../models/web-view-app-link-question.js";
import { Resources } from "../resources.js";
import type { WebViewAppLinkBook } from "./web-view-app-link-book.js";
import { WebViewAppLinkPolicy } from "./web-view-app-link-policy.js";
import { WebViewOriginCheck } from "./web-view-origin-check.js";

export class WebViewAppLinks {
  private readonly book: WebViewAppLinkBook;
  private readonly shell: IWebViewAppLinkShell;
  private readonly readState: () => IWebViewAppLinkState;
  private readonly refuse: (reason: string, origin: string) => void;
  private readonly emit: (kind: WebViewEventKind, details: JsonObject) => void;
  private question: WebViewAppLinkQuestion | null = null;
  private asked: number = 0;

  public constructor(book: WebViewAppLinkBook, shell: IWebViewAppLinkShell, readState: () => IWebViewAppLinkState, refuse: (reason: string, origin: string) => void,
    emit: (kind: WebViewEventKind, details: JsonObject) => void) {
    this.book = book;
    this.shell = shell;
    this.readState = readState;
    this.refuse = refuse;
    this.emit = emit;
  }

  public async followAsync(address: string): Promise<void> {
    const kind = WebViewAppLinkPolicy.judge(address);
    const { origin, isControlled, canRemember } = this.readState();
    if (kind === WebViewAppLinkKind.Refused || isControlled || Object.isNull(origin) || !WebViewOriginCheck.isSiteOrigin(origin))
      return;
    const link = new URL(address);
    const app = this.shell.findApp(link.href);
    if (Object.isNull(app))
      return this.refuse(Resources.appMissingRequest, origin);
    const scheme = link.protocol.slice(0, -1);
    const setting = kind === WebViewAppLinkKind.Opens ? WebViewPermissionSetting.Allow : this.book.find(origin, scheme, app);
    if (setting === WebViewPermissionSetting.Block)
      return;
    if (setting === WebViewPermissionSetting.Allow && (canRemember || kind === WebViewAppLinkKind.Opens))
      return this.openAsync(link.href, origin);
    this.ask(new WebViewAppLinkQuestion(String(this.asked += 1), origin, scheme, app, link.href), canRemember);
  }

  public async answerAsync(id: string, answer: WebViewPermissionAnswer): Promise<boolean> {
    const question = this.question;
    if (Object.isNull(question) || question.id !== id)
      return false;
    this.question = null;
    const canRemember = this.readState().canRemember;
    if (answer === WebViewPermissionAnswer.Block || (answer === WebViewPermissionAnswer.Allow && canRemember)) {
      const setting = answer === WebViewPermissionAnswer.Allow ? WebViewPermissionSetting.Allow : WebViewPermissionSetting.Block;
      void this.book.setAsync(new WebViewSiteApp(question.origin, question.scheme, question.app, setting));
    }
    if (answer === WebViewPermissionAnswer.Allow || answer === WebViewPermissionAnswer.AllowOnce)
      await this.openAsync(question.address, question.origin);
    return true;
  }

  public leave(): void {
    const question = this.question;
    this.question = null;
    if (!Object.isNull(question))
      this.emit(WebViewEventKind.AppLinkSettled, { [Resources.idField]: question.id });
  }

  private ask(question: WebViewAppLinkQuestion, canRemember: boolean): void {
    this.leave();
    this.question = question;
    this.emit(WebViewEventKind.AppLinkRequested, {
      [Resources.idField]: question.id,
      [Resources.originField]: question.origin,
      [Resources.schemeField]: question.scheme,
      [Resources.appField]: question.app,
      [Resources.canRememberField]: canRemember
    });
  }

  private async openAsync(address: string, origin: string): Promise<void> {
    if (!await this.shell.openAsync(address))
      this.refuse(Resources.appMissingRequest, origin);
  }
}
