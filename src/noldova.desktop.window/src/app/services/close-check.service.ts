/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { DialogRef } from "@angular/cdk/dialog";
import { Injectable, Injector, type Signal, type WritableSignal, effect, inject, signal, untracked } from "@angular/core";

import "@noldova/context.core";
import { DialogService } from "@noldova/ui.components.angular";

import { CloseNoticeDialogComponent } from "../components/close-notice-dialog/close-notice-dialog.component.js";
import { CloseNotice } from "../models/close-notice.js";
import { DocumentTab } from "../models/layout/document-tab.js";
import type { Tab } from "../models/layout/tab.js";
import { ProductName } from "../models/product-name.js";
import { Resources } from "../../resources.js";
import { DialogCoverService } from "./dialog-cover.service.js";
import { LayoutService } from "./layout.service.js";
import { PreloadBridgeService } from "./preload-bridge.service.js";
import { TabFocusService } from "./tab-focus.service.js";
import { TabLabelService } from "./tab-label.service.js";

@Injectable({ providedIn: "root" })
export class CloseCheckService {
  private readonly layout: LayoutService = inject(LayoutService);
  private readonly labels: TabLabelService = inject(TabLabelService);
  private readonly tabFocus: TabFocusService = inject(TabFocusService);
  private readonly bridge: PreloadBridgeService = inject(PreloadBridgeService);
  private readonly dialogs: DialogService = inject(DialogService);
  private readonly covers: DialogCoverService = inject(DialogCoverService);
  private readonly injector: Injector = inject(Injector);
  private readonly checks: Map<string, (instance: string) => Promise<boolean>> = new Map();
  private readonly asking: Map<Tab, Promise<boolean>> = new Map();
  private readonly batches: Set<Map<Tab, boolean>> = new Set();
  private readonly noticeValue: WritableSignal<CloseNotice | null> = signal(null);
  private dialog: DialogRef<unknown, CloseNoticeDialogComponent> | null = null;
  private answerNotice: ((canClose: boolean) => void) | null = null;
  private confirming: Promise<boolean> | null = null;

  public readonly notice: Signal<CloseNotice | null> = this.noticeValue.asReadonly();

  public register(document: string, check: (instance: string) => Promise<boolean>): () => void {
    this.checks.set(document, check);
    return () => {
      if (this.checks.get(document) === check)
        this.checks.delete(document);
    };
  }

  public close(tabs: readonly Tab[], moveFocus: () => void): void {
    const open = this.openTabs().filter(t => tabs.some(u => u.equals(t)));
    if (!this.asksFor(open)) {
      this.layout.closeTabs(open);
      moveFocus();
      return;
    }
    const moveIfUnmoved = this.tabFocus.watchPlace();
    void this.agreeAsync(open).then(t => {
      this.layout.closeTabs(t);
      moveIfUnmoved(moveFocus);
    });
  }

  public async closeTogetherAsync(tabs: readonly Tab[], closing: (closed: readonly Tab[]) => void): Promise<void> {
    const listOpen = (): readonly Tab[] => this.layout.available().groups.flatMap(t => t.tabs).filter(t => tabs.some(u => u.equals(t)));
    const asked = listOpen();
    const agreed = this.asksFor(asked) ? await this.agreeAsync(asked) : asked;
    const open = listOpen();
    if (open.length === 0 || !open.every(t => agreed.includes(t)))
      return;
    closing(open);
    this.layout.closeTabs(open);
  }

  public async confirmWindowCloseAsync(requestId: string, isQuitting: boolean): Promise<boolean> {
    const tabs = this.openTabs();
    if (!tabs.some(t => this.hasCheck(t)))
      return true;
    this.confirming ??= this.confirmTabsAsync(tabs, isQuitting).finally(() => {
      this.confirming = null;
    });
    const confirming = this.confirming;
    await this.bridge.holdCloseAsync(requestId);
    return confirming;
  }

  public chooseInNotice(canClose: boolean): void {
    this.answerNotice?.(canClose);
  }

  private async confirmTabsAsync(tabs: readonly Tab[], isQuitting: boolean): Promise<boolean> {
    for (const tab of tabs) {
      const check = this.checkOf(tab);
      if (!Object.isNull(check) && !await this.askWithNoticeAsync(tab, check, isQuitting))
        return false;
    }
    return true;
  }

  private asksFor(tabs: readonly Tab[]): boolean {
    return tabs.some(t => this.hasCheck(t) || this.asking.has(t));
  }

  private async agreeAsync(tabs: readonly Tab[]): Promise<readonly Tab[]> {
    const answers: Map<Tab, boolean> = new Map();
    const agreed: Set<Tab> = new Set();
    this.batches.add(answers);
    try {
      for (const tab of tabs) {
        if (!this.openTabs().includes(tab))
          continue;
        const check = this.checkOf(tab);
        const answer = this.asking.get(tab) ?? answers.get(tab) ?? (Object.isNull(check) || this.askAsync(tab, check));
        if (!await answer)
          break;
        agreed.add(tab);
      }
      await this.settleAsync(agreed, answers);
    }
    finally {
      this.batches.delete(answers);
    }
    return this.openTabs().filter(t => agreed.has(t) && answers.get(t) !== false);
  }

  private async settleAsync(agreed: ReadonlySet<Tab>, answers: ReadonlyMap<Tab, boolean>): Promise<void> {
    let running = this.runningOf(agreed, answers);
    while (running.length > 0) {
      await Promise.all(running);
      running = this.runningOf(agreed, answers);
    }
  }

  private runningOf(agreed: ReadonlySet<Tab>, answers: ReadonlyMap<Tab, boolean>): readonly Promise<boolean>[] {
    return [...this.asking].filter(([tab]) => agreed.has(tab) && answers.get(tab) !== false).map(([, answer]) => answer);
  }

  private openTabs(): readonly Tab[] {
    return this.layout.layout().groups.flatMap(t => t.tabs);
  }

  private askAsync(tab: Tab, check: () => Promise<boolean>): Promise<boolean> {
    const running = this.asking.get(tab);
    if (!Object.isUndefined(running))
      return running;
    const asking = CloseCheckService.runAsync(check).then(t => this.noteAnswer(tab, t)).finally(() => this.asking.delete(tab));
    this.asking.set(tab, asking);
    return asking;
  }

  private noteAnswer(tab: Tab, canClose: boolean): boolean {
    for (const answers of this.batches)
      answers.set(tab, canClose);
    return canClose;
  }

  private static async runAsync(check: () => Promise<boolean>): Promise<boolean> {
    return check();
  }

  private askWithNoticeAsync(tab: Tab, check: () => Promise<boolean>, isQuitting: boolean): Promise<boolean> {
    return new Promise<boolean>(resolve => {
      let isAnswered = false;
      const finish = (canClose: boolean): void => {
        if (isAnswered)
          return;
        isAnswered = true;
        stopNotice();
        this.closeNotice(finish);
        resolve(canClose);
      };
      const stopNotice = this.startNotice(() => this.showNotice(tab, isQuitting, finish));
      void this.askAsync(tab, check).then(finish);
    });
  }

  private startNotice(show: () => void): () => void {
    let remaining = Resources.closeNoticeDelay;
    let startedAt = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const watch = effect(() => {
      const isCovered = this.covers.openDialogs().size > 0;
      untracked(() => {
        if (isCovered && !Object.isUndefined(timer)) {
          clearTimeout(timer);
          timer = undefined;
          remaining -= Date.now() - startedAt;
        }
        else if (!isCovered && Object.isUndefined(timer)) {
          startedAt = Date.now();
          timer = setTimeout(show, Math.max(remaining, 0));
        }
      });
    }, { injector: this.injector });
    return () => {
      watch.destroy();
      clearTimeout(timer);
    };
  }

  private showNotice(tab: Tab, isQuitting: boolean, finish: (canClose: boolean) => void): void {
    this.answerNotice = finish;
    this.noticeValue.set(new CloseNotice(Resources.formatCloseNoticeTitle(this.labels.headingOf(tab).title), Resources.formatCloseNoticeText(ProductName.current, isQuitting)));
    const dialog = this.dialogs.open(CloseNoticeDialogComponent, Resources.keepOpenFocusSelector);
    this.dialog = dialog;
    dialog.closed.subscribe(() => finish(false));
  }

  private closeNotice(finish: (canClose: boolean) => void): void {
    if (this.answerNotice !== finish)
      return;
    this.answerNotice = null;
    this.noticeValue.set(null);
    const dialog = this.dialog;
    this.dialog = null;
    dialog?.close();
  }

  private hasCheck(tab: Tab): boolean {
    return !Object.isNull(this.checkOf(tab));
  }

  private checkOf(tab: Tab): (() => Promise<boolean>) | null {
    if (!(tab instanceof DocumentTab) || Object.isUndefined(tab.instance))
      return null;
    const check = this.checks.get(tab.name);
    const instance = tab.instance;
    return Object.isUndefined(check) ? null : () => check(instance);
  }
}
