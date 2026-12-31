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
import type { WebViewApp } from "../models/web-view-app.js";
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
  private leaves: number = 0;

  public constructor(book: WebViewAppLinkBook, shell: IWebViewAppLinkShell, readState: () => IWebViewAppLinkState, refuse: (reason: string, origin: string) => void,
    emit: (kind: WebViewEventKind, details: JsonObject) => void) {
    this.book = book;
    this.shell = shell;
    this.readState = readState;
    this.refuse = refuse;
    this.emit = emit;
  }

  public async followAsync(address: string, isCurrent: () => boolean): Promise<boolean> {
    const kind = WebViewAppLinkPolicy.judge(address);
    const { origin, isControlled } = this.readState();
    if (kind === WebViewAppLinkKind.Refused || isControlled || Object.isNull(origin) || !WebViewOriginCheck.isSiteOrigin(origin))
      return true;
    const link = new URL(address);
    const app = await this.shell.findAppAsync(link.href);
    if (!isCurrent())
      return false;
    await this.takeAsync(link, origin, app, kind === WebViewAppLinkKind.Opens);
    return true;
  }

  public async answerAsync(id: string, answer: WebViewPermissionAnswer): Promise<boolean> {
    const question = this.question;
    if (Object.isNull(question) || question.id !== id)
      return false;
    this.question = null;
    if (answer === WebViewPermissionAnswer.Block)
      this.remember(question, WebViewPermissionSetting.Block);
    if (answer === WebViewPermissionAnswer.Allow || answer === WebViewPermissionAnswer.AllowOnce)
      await this.openAnsweredAsync(question, answer === WebViewPermissionAnswer.Allow);
    return true;
  }

  public leave(): void {
    this.leaves += 1;
    const question = this.question;
    this.question = null;
    if (!Object.isNull(question))
      this.emit(WebViewEventKind.AppLinkSettled, { [Resources.idField]: question.id });
  }

  private async takeAsync(link: URL, origin: string, app: WebViewApp | null, opensAtOnce: boolean): Promise<void> {
    if (Object.isNull(app))
      return this.refuse(Resources.appMissingRequest, origin);
    const canRemember = this.readState().canRemember && !Object.isNull(app.handler);
    const scheme = link.protocol.slice(0, -1);
    const setting = opensAtOnce ? WebViewPermissionSetting.Allow : this.book.find(origin, scheme, app);
    if (setting === WebViewPermissionSetting.Block)
      return;
    if (setting === WebViewPermissionSetting.Allow && (canRemember || opensAtOnce))
      return this.openAsync(link.href, origin);
    this.ask(new WebViewAppLinkQuestion(String(this.asked += 1), origin, scheme, app, link.href), canRemember);
  }

  private async openAnsweredAsync(question: WebViewAppLinkQuestion, isRemembered: boolean): Promise<void> {
    const leaves = this.leaves;
    const app = await this.shell.findAppAsync(question.address);
    if (this.leaves !== leaves)
      return;
    if (Object.isNull(app) || !app.isSame(question.app))
      return this.takeAsync(new URL(question.address), question.origin, app, false);
    if (isRemembered && this.readState().canRemember && !Object.isNull(app.handler))
      this.remember(question, WebViewPermissionSetting.Allow);
    await this.openAsync(question.address, question.origin);
  }

  private remember(question: WebViewAppLinkQuestion, setting: WebViewPermissionSetting): void {
    void this.book.setAsync(new WebViewSiteApp(question.origin, question.scheme, question.app.name, setting), question.app.handler);
  }

  private ask(question: WebViewAppLinkQuestion, canRemember: boolean): void {
    this.leave();
    this.question = question;
    this.emit(WebViewEventKind.AppLinkRequested, {
      [Resources.idField]: question.id,
      [Resources.originField]: question.origin,
      [Resources.schemeField]: question.scheme,
      [Resources.appField]: question.app.name,
      [Resources.canRememberField]: canRemember
    });
  }

  private async openAsync(address: string, origin: string): Promise<void> {
    if (!await this.shell.openAsync(address))
      this.refuse(Resources.appMissingRequest, origin);
  }
}
