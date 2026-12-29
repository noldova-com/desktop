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
import { TabLabelService } from "./tab-label.service.js";

@Injectable({ providedIn: "root" })
export class CloseCheckService {
  private readonly layout: LayoutService = inject(LayoutService);
  private readonly labels: TabLabelService = inject(TabLabelService);
  private readonly bridge: PreloadBridgeService = inject(PreloadBridgeService);
  private readonly dialogs: DialogService = inject(DialogService);
  private readonly covers: DialogCoverService = inject(DialogCoverService);
  private readonly injector: Injector = inject(Injector);
  private readonly checks: Map<string, (instance: string) => Promise<boolean>> = new Map();
  private readonly asking: Map<string, Promise<boolean>> = new Map();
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

  public close(tabs: readonly Tab[], done: () => void): void {
    if (!tabs.some(t => this.hasCheck(t))) {
      this.layout.closeTabs(tabs.filter(t => !this.asking.has(t.key)));
      done();
      return;
    }
    void this.closeCheckedAsync(tabs).then(done);
  }

  public async closeTogetherAsync(tabs: readonly Tab[], closing: () => void): Promise<void> {
    for (const tab of tabs) {
      const check = this.checkOf(tab);
      if (!Object.isNull(check) && !await this.askAsync(tab, check))
        return;
    }
    closing();
    this.layout.closeTabs(tabs.filter(t => this.layout.layout().isOpen(t)));
  }

  public async confirmWindowCloseAsync(requestId: string, isQuitting: boolean): Promise<boolean> {
    const tabs = this.layout.layout().groups.flatMap(t => t.tabs);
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

  private async closeCheckedAsync(tabs: readonly Tab[]): Promise<void> {
    const closing: Tab[] = [];
    for (const tab of tabs) {
      if (this.asking.has(tab.key))
        continue;
      const check = this.checkOf(tab);
      if (!Object.isNull(check) && !await this.askAsync(tab, check))
        break;
      closing.push(tab);
    }
    this.layout.closeTabs(closing.filter(t => this.layout.layout().isOpen(t)));
  }

  private askAsync(tab: Tab, check: () => Promise<boolean>): Promise<boolean> {
    const running = this.asking.get(tab.key);
    if (!Object.isUndefined(running))
      return running;
    const asking = CloseCheckService.runAsync(check).finally(() => this.asking.delete(tab.key));
    this.asking.set(tab.key, asking);
    return asking;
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
