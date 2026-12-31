/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonObject } from "@noldova/context.json";
import { WebViewEventKind, WebViewPermission, WebViewPermissionAnswer, WebViewPermissionSetting, WebViewSitePermission } from "@noldova/desktop.protocol";

import type { IWebViewPermissionRequest } from "../interfaces/i-web-view-permission-request.js";
import type { IWebViewPermissionState } from "../interfaces/i-web-view-permission-state.js";
import type { WebViewHistory } from "../models/web-view-history.js";
import { WebViewPermissionQuestion } from "../models/web-view-permission-question.js";
import { Resources } from "../resources.js";
import type { WebViewAskedLoad } from "./web-view-asked-load.js";
import type { WebViewPermissionBook } from "./web-view-permission-book.js";
import { WebViewOriginCheck } from "./web-view-origin-check.js";

export class WebViewPermissionGate {
  private readonly declared: readonly WebViewPermission[];
  private readonly book: WebViewPermissionBook;
  private readonly readState: () => IWebViewPermissionState;
  private readonly wasPressedAsync: (request: IWebViewPermissionRequest) => Promise<boolean>;
  private readonly askSystemAsync: (permission: WebViewPermission) => Promise<boolean>;
  private readonly refuse: (reason: string, permissions: readonly WebViewPermission[], request: IWebViewPermissionRequest) => void;
  private readonly emit: (kind: WebViewEventKind, details: JsonObject) => void;
  private readonly focusAsync: () => Promise<void>;
  private readonly questions: Map<string, WebViewPermissionQuestion> = new Map();
  private readonly dismissals: Map<string, number> = new Map();
  private once: ReadonlySet<WebViewPermission> = new Set();
  private onceOrigin: string | null = null;
  private documents: number = 0;
  private asked: number = 0;
  private controls: number = 0;
  private isMarked: boolean = false;
  private load: WebViewAskedLoad | null = null;
  private loadControls: number | null = null;
  private ownIndex: number = 0;
  private hasDevices: boolean = false;

  public constructor(declared: readonly WebViewPermission[], book: WebViewPermissionBook, readState: () => IWebViewPermissionState,
    wasPressedAsync: (request: IWebViewPermissionRequest) => Promise<boolean>, askSystemAsync: (permission: WebViewPermission) => Promise<boolean>,
    refuse: (reason: string, permissions: readonly WebViewPermission[], request: IWebViewPermissionRequest) => void, emit: (kind: WebViewEventKind, details: JsonObject) => void,
    focusAsync: () => Promise<void>) {
    this.declared = declared;
    this.book = book;
    this.readState = readState;
    this.wasPressedAsync = wasPressedAsync;
    this.askSystemAsync = askSystemAsync;
    this.refuse = refuse;
    this.emit = emit;
    this.focusAsync = focusAsync;
  }

  public get controlCount(): number {
    return this.controls;
  }

  public get holdsDevices(): boolean {
    return this.hasDevices;
  }

  public get isAsking(): boolean {
    return this.questions.size > 0;
  }

  public allows(permissions: readonly WebViewPermission[], request: IWebViewPermissionRequest): boolean {
    const origin = this.originOf(permissions, request);
    return !Object.isNull(origin) && permissions.every(t => this.isAllowed(origin, t));
  }

  public async requestAsync(permissions: readonly WebViewPermission[], request: IWebViewPermissionRequest): Promise<boolean> {
    const origin = this.originOf(permissions, request);
    if (Object.isNull(origin))
      return this.refuseFor(Resources.permissionRequest, permissions, request);
    const { isControlled, isPressed, relays } = this.readState();
    if (isControlled)
      return this.refuseFor(Resources.permissionRequest, permissions, request);
    if (permissions.some(t => this.book.find(origin, t) === WebViewPermissionSetting.Block))
      return false;
    const document = this.documents;
    const controls = this.controls;
    const isReading = permissions.includes(WebViewPermission.ClipboardRead);
    const isPersons = !isReading || (isPressed && await this.wasPressedAsync(request) && this.isPersons(relays));
    if (document !== this.documents)
      return false;
    if (!isPersons)
      return this.refuseFor(Resources.permissionRequest, permissions, request);
    const undecided = permissions.filter(t => !this.isAllowed(origin, t));
    if (undecided.length > 0 && !await this.askAsync(origin, undecided, isPressed))
      return false;
    if (isReading)
      await this.focusAsync();
    for (const permission of permissions)
      if (document === this.documents && !await this.askSystemAsync(permission))
        return this.refuseFor(Resources.systemPermissionRequest, permissions, request);
    if (document !== this.documents)
      return false;
    if (controls !== this.controls || (isReading && !this.isPersons(relays)))
      return this.refuseFor(Resources.permissionRequest, permissions, request);
    this.hasDevices ||= !isReading;
    if (undecided.length === 0)
      this.emit(WebViewEventKind.PermissionUsed, { [Resources.originField]: origin, [Resources.permissionsField]: [...permissions] });
    return true;
  }

  public answer(id: string, answer: WebViewPermissionAnswer): boolean {
    const question = this.questions.get(id);
    if (Object.isUndefined(question))
      return false;
    this.questions.delete(id);
    const { origin, permissions } = question;
    const canRemember = !this.isMarked;
    if ((answer === WebViewPermissionAnswer.Allow && canRemember) || answer === WebViewPermissionAnswer.Block) {
      const setting = answer === WebViewPermissionAnswer.Allow ? WebViewPermissionSetting.Allow : WebViewPermissionSetting.Block;
      void this.book.setAsync(permissions.map(t => new WebViewSitePermission(origin, t, setting)));
    }
    if (answer === WebViewPermissionAnswer.AllowOnce && canRemember) {
      this.once = new Set([...this.once, ...permissions]);
      this.onceOrigin = origin;
    }
    if (answer === WebViewPermissionAnswer.Dismiss)
      this.dismissals.set(WebViewPermissionGate.format(origin, permissions), this.readState().presses);
    question.settle(answer === WebViewPermissionAnswer.AllowOnce || answer === WebViewPermissionAnswer.Allow);
    return true;
  }

  public expect(load: WebViewAskedLoad | null, controls: number | null): void {
    this.load = load;
    this.loadControls = controls;
  }

  public noteDocument(address: string, readHistory: () => WebViewHistory): void {
    if (URL.parse(address)?.origin !== this.onceOrigin)
      this.forgetOnce();
    this.leave();
    this.hasDevices = false;
    if (this.ownIndex > 0 && address !== Resources.blankPage && readHistory().index < this.ownIndex)
      this.isMarked = true;
    if (this.load?.isAt(address) !== true)
      return;
    this.load = null;
    if (!this.isMarked || this.loadControls !== this.controls || this.readState().hasPopUp)
      return;
    const { entries, index } = readHistory();
    if (index !== entries.length - 1)
      return;
    this.isMarked = false;
    this.ownIndex = index;
  }

  public get isUsedByAgent(): boolean {
    return this.isMarked;
  }

  public noteControl(): void {
    this.controls += 1;
    this.isMarked = true;
    this.endQuestions();
  }

  public leave(): void {
    this.documents += 1;
    this.endQuestions();
  }

  public forgetOnce(): void {
    this.once = new Set();
    this.onceOrigin = null;
  }

  private askAsync(origin: string, permissions: readonly WebViewPermission[], fromPress: boolean): Promise<boolean> {
    const waiting = [...this.questions.values()].find(t => t.asksFor(permissions));
    if (!Object.isUndefined(waiting))
      return waiting.answered;
    if (this.dismissals.get(WebViewPermissionGate.format(origin, permissions)) === this.readState().presses)
      return Promise.resolve(false);
    this.asked += 1;
    const question = new WebViewPermissionQuestion(String(this.asked), origin, permissions);
    this.questions.set(question.id, question);
    this.emit(WebViewEventKind.PermissionRequested, {
      [Resources.idField]: question.id,
      [Resources.originField]: origin,
      [Resources.permissionsField]: [...permissions],
      [Resources.fromPressField]: fromPress,
      [Resources.canRememberField]: !this.isMarked
    });
    return question.answered;
  }

  private endQuestions(): void {
    for (const question of [...this.questions.values()]) {
      this.questions.delete(question.id);
      question.settle(false);
      this.emit(WebViewEventKind.PermissionSettled, { [Resources.idField]: question.id });
    }
  }

  private isPersons(relays: number): boolean {
    const state = this.readState();
    return !state.isControlled && state.relays === relays;
  }

  private isAllowed(origin: string, permission: WebViewPermission): boolean {
    const setting = this.book.find(origin, permission);
    return !this.isMarked && (setting === WebViewPermissionSetting.Allow
      || (setting === WebViewPermissionSetting.Ask && this.onceOrigin === origin && this.once.has(permission)));
  }

  private originOf(permissions: readonly WebViewPermission[], request: IWebViewPermissionRequest): string | null {
    const origin = URL.parse(request.requestingUrl)?.origin;
    const isKnown = permissions.length > 0 && permissions.every(t => this.declared.includes(t));
    return isKnown && request.isMainFrame && !Object.isUndefined(origin) && WebViewOriginCheck.isSiteOrigin(origin) && this.readState().origin === origin ? origin : null;
  }

  private refuseFor(reason: string, permissions: readonly WebViewPermission[], request: IWebViewPermissionRequest): boolean {
    this.refuse(reason, permissions, request);
    return false;
  }

  private static format(origin: string, permissions: readonly WebViewPermission[]): string {
    return `${permissions.join(Resources.nameSeparator)} ${origin}`;
  }
}
