/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DOCUMENT } from "@angular/common";
import { DestroyRef, EnvironmentInjector, Injectable, type Signal, type WritableSignal, afterNextRender, inject, signal } from "@angular/core";

import "@noldova/context.core";

import type { Tab } from "../models/layout/tab.js";
import { PageFocus } from "../models/page-focus.js";
import { PlacedFocus } from "../models/placed-focus.js";
import { AutomaticFocusService } from "./automatic-focus.service.js";
import { Resources } from "../../resources.js";

@Injectable({ providedIn: "root" })
export class TabFocusService {
  private readonly document: Document = inject(DOCUMENT);
  private readonly environment: EnvironmentInjector = inject(EnvironmentInjector);
  private readonly automaticFocus: AutomaticFocusService = inject(AutomaticFocusService);
  private readonly contentValue: WritableSignal<string | null> = signal(null);
  private readonly pages: Map<string, PageFocus> = new Map();
  private timer: ReturnType<typeof setTimeout> | undefined = undefined;
  private isContentForModule: boolean = false;
  private placed: PlacedFocus | null = null;
  private presses: number = 0;

  public readonly content: Signal<string | null> = this.contentValue.asReadonly();

  public constructor() {
    const listener = (event: Event): void => this.notice(event);
    const events = [Resources.focusInEvent, Resources.pointerDownEvent, Resources.keyDownEvent];
    for (const name of events)
      this.document.addEventListener(name, listener, true);
    inject(DestroyRef).onDestroy(() => {
      for (const name of events)
        this.document.removeEventListener(name, listener, true);
      this.drop();
    });
  }

  public focus(tab: Tab): void {
    afterNextRender(() => this.elementOf(tab)?.focus({ preventScroll: true }), { injector: this.environment });
  }

  public focusContent(tab: Tab): void {
    this.askContent(tab, false);
  }

  public focusContentForModule(tab: Tab): void {
    this.askContent(tab, true);
  }

  public enterContent(enter: () => boolean): boolean {
    return this.isContentForModule ? this.automaticFocus.run(enter) : enter();
  }

  public isContentAsked(tab: Tab): boolean {
    return this.contentValue() === tab.key;
  }

  public settleContent(tab: Tab): void {
    if (this.isContentAsked(tab))
      this.drop();
  }

  public followActive(tabs: readonly Tab[], active: Tab | null): void {
    if (tabs.some(t => this.isContentAsked(t) && !t.equals(active)))
      this.drop();
  }

  public focusPage(tab: Tab): void {
    afterNextRender(() => this.restorePage(tab), { injector: this.environment });
  }

  public focusIfLost(tab: Tab): void {
    afterNextRender(() => this.restoreIfLost(tab), { injector: this.environment });
  }

  public focusIfLostForModule(tab: Tab): void {
    afterNextRender(() => this.automaticFocus.run(() => this.restoreIfLost(tab)), { injector: this.environment });
  }

  public focusTabIfLost(tab: Tab): void {
    afterNextRender(() => {
      const active = this.document.activeElement;
      if (Object.isNull(active) || active === this.document.body)
        this.elementOf(tab)?.focus({ preventScroll: true });
    }, { injector: this.environment });
  }

  public watchPlace(): (move: () => void) => void {
    let start = this.document.activeElement;
    const presses = this.presses;
    const isUnmoved = (): boolean => {
      const active = this.document.activeElement;
      if (Object.isNull(active) || active === this.document.body || active === start)
        return true;
      return presses === this.presses && !TabFocusService.isInOverlay(active) && !active.matches(Resources.webViewGuestSelector);
    };
    if (TabFocusService.isInOverlay(start)) {
      const adopt = (): void => {
        if (presses === this.presses && TabFocusService.isInOverlay(start))
          start = this.document.activeElement;
      };
      this.document.addEventListener(Resources.focusInEvent, adopt, true);
      afterNextRender(() => {
        this.document.removeEventListener(Resources.focusInEvent, adopt, true);
        adopt();
      }, { injector: this.environment });
    }
    return move => {
      if (isUnmoved()) {
        move();
        return;
      }
      afterNextRender(() => {
        if (isUnmoved())
          move();
      }, { injector: this.environment });
    };
  }

  public notePage(tab: Tab, page: HTMLElement, element: HTMLElement): void {
    this.pages.set(tab.key, new PageFocus(page, element));
  }

  public forgetPage(page: HTMLElement): void {
    for (const [key, focus] of [...this.pages])
      if (focus.page === page)
        this.pages.delete(key);
  }

  public notePlaced(tab: Tab): void {
    const active = this.document.activeElement;
    this.placed = Object.isNull(active) ? null : new PlacedFocus(tab.key, active, this.automaticFocus.isRunning, performance.now() + Resources.contentFocusTimeout);
  }

  public enterView(tab: Tab, view: HTMLElement): void {
    const placed = this.placed;
    if (placed?.key !== tab.key || placed.element !== this.document.activeElement || performance.now() > placed.until)
      return;
    const enter = (): void => view.focus({ preventScroll: true });
    if (placed.isAutomatic)
      this.automaticFocus.run(enter);
    else
      enter();
  }

  public viewOf(tab: Tab): HTMLElement | null {
    const content = [...this.document.querySelectorAll<HTMLElement>(Resources.tabContentSelector)].find(t => t.dataset[Resources.tabContentData] === tab.key);
    return [...content?.querySelectorAll<HTMLElement>(Resources.webViewGuestSelector) ?? []]
      .find(t => t.checkVisibility({ visibilityProperty: true }) && Object.isNull(t.closest(Resources.behindWebViewSelector))) ?? null;
  }

  private askContent(tab: Tab, isForModule: boolean): void {
    this.drop();
    this.isContentForModule = isForModule;
    this.contentValue.set(tab.key);
    this.timer = setTimeout(() => this.drop(), Resources.contentFocusTimeout);
  }

  private restoreIfLost(tab: Tab): void {
    const active = this.document.activeElement;
    if (Object.isNull(active) || active === this.document.body)
      this.restorePage(tab);
  }

  private restorePage(tab: Tab): void {
    if (this.pages.get(tab.key)?.restore() === true)
      return;
    (this.viewOf(tab) ?? this.elementOf(tab))?.focus({ preventScroll: true });
    this.notePlaced(tab);
  }

  private static isInOverlay(target: EventTarget | null): boolean {
    return target instanceof Element && !Object.isNull(target.closest(Resources.overlaySelector));
  }

  private notice(event: Event): void {
    if (event.type !== Resources.focusInEvent && !TabFocusService.isInOverlay(event.target))
      this.presses += 1;
    if (event.type !== Resources.focusInEvent || event.target !== this.placed?.element)
      this.placed = null;
    const key = this.contentValue();
    if (Object.isNull(key))
      return;
    if (!(event.target instanceof Element) || Object.isNull(event.target.closest(Resources.formatTabFocusArea(key))))
      this.drop();
  }

  private drop(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.contentValue.set(null);
  }

  private elementOf(tab: Tab): HTMLElement | null | undefined {
    const elements = [...this.document.querySelectorAll<HTMLElement>(Resources.tabKeySelector)].filter(t => t.dataset[Resources.tabKeyData] === tab.key);
    const element = elements.find(t => t.checkVisibility({ visibilityProperty: true })) ?? elements[0];
    return element?.checkVisibility({ visibilityProperty: true }) === false
      ? element.closest(Resources.tabRowSelector)?.querySelector<HTMLElement>(Resources.tabListButtonSelector)
      : element;
  }
}
