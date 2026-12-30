/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { FocusTrapFactory, InteractivityChecker } from "@angular/cdk/a11y";
import { NgComponentOutlet } from "@angular/common";
import {
  Component, DestroyRef, ElementRef, ErrorHandler, Injector, type InputSignal, type ResourceRef, type Signal, type Type, type WritableSignal, afterRenderEffect, computed,
  inject, input, resource, signal, untracked
} from "@angular/core";

import "@noldova/context.core";
import { ModuleState } from "@noldova/desktop.protocol";

import { ContentPadding } from "../../enums/content-padding.js";
import { PageNotLoadedException } from "../../exceptions/page-not-loaded.exception.js";
import { PageReadinessFailedException } from "../../exceptions/page-readiness-failed.exception.js";
import { ContentPaddingRef } from "../../models/content-padding-ref.js";
import type { ContributionMatch } from "../../models/contribution-match.js";
import { Bounds } from "../../models/layout/bounds.js";
import { DocumentTab } from "../../models/layout/document-tab.js";
import type { Tab } from "../../models/layout/tab.js";
import { ModuleFailure } from "../../models/module-failure.js";
import { PageTokens } from "../../models/page-tokens.js";
import { TabContent } from "../../models/tab-content.js";
import { TabRevision } from "../../models/tab-revision.js";
import { ToolbarBandPage } from "../../models/toolbar-band-page.js";
import type { WindowPartContext } from "../../models/window-part-context.js";
import { WindowPartTokens } from "../../models/window-part-tokens.js";
import { Resources } from "../../../resources.js";
import { DockGrowthService } from "../../services/dock-growth.service.js";
import { LayoutService } from "../../services/layout.service.js";
import { LoadedComponentService } from "../../services/loaded-component.service.js";
import { ModuleStatusService } from "../../services/module-status.service.js";
import { TabFocusService } from "../../services/tab-focus.service.js";
import { TabLabelService } from "../../services/tab-label.service.js";
import { WindowPartHostService } from "../../services/window-part-host.service.js";
import { ModuleFailureCardComponent } from "../module-failure-card/module-failure-card.component.js";

@Component({
  selector: "nol-tab-content",
  imports: [NgComponentOutlet],
  templateUrl: "./tab-content.component.html",
  styleUrl: "./tab-content.component.css",
  host: {
    "[class.nol-tab-content-padded]": "isPadded()",
    "[class.nol-tab-content-docked]": "isDocked()",
    "[attr.data-tab-content]": "tab().key",
    "[attr.data-part-owner]": "owner()",
    "(focusin)": "remember($event)"
  }
})
export class TabContentComponent {
  private readonly host: WindowPartHostService = inject(WindowPartHostService);
  private readonly labels: TabLabelService = inject(TabLabelService);
  private readonly injector: Injector = inject(Injector);
  private readonly tabFocus: TabFocusService = inject(TabFocusService);
  private readonly focusTraps: FocusTrapFactory = inject(FocusTrapFactory);
  private readonly checker: InteractivityChecker = inject(InteractivityChecker);
  private readonly growth: DockGrowthService = inject(DockGrowthService);
  private readonly layout: LayoutService = inject(LayoutService);
  private readonly statuses: ModuleStatusService = inject(ModuleStatusService);
  private readonly errors: ErrorHandler = inject(ErrorHandler);
  private readonly components: LoadedComponentService = inject(LoadedComponentService);
  private readonly revision: Signal<number> = computed(() => this.host.revisionOf(this.tab()));
  private readonly stableTab: Signal<Tab> = computed(() => this.tab(), { equal: (a, b) => a.equals(b) });
  private readonly isActiveDocument: Signal<boolean> = computed(() => this.tab().equals(this.layout.layout().documents.active));
  private focused: HTMLElement | null = null;
  private beforeBand: HTMLElement | null = null;
  private isRetrying: boolean = false;
  private readonly changes: MutationObserver = new MutationObserver(() => this.retry());
  private readonly failedModule: WritableSignal<string | null> = signal(null);
  private readonly isWaitingForPage: WritableSignal<boolean> = signal(false);
  private readonly ready: Signal<TabContent | null> = computed(() => {
    const tab = this.stableTab();
    this.revision();
    return untracked(() => this.findReady(tab));
  });
  private readonly loaded: ResourceRef<TabContent | null | undefined> = resource({
    params: () => Object.isNull(this.ready()) ? new TabRevision(this.stableTab(), this.revision()) : undefined,
    loader: ({ params, abortSignal }) => this.loadAsync(params.tab, abortSignal)
  });
  private readonly pageFailure: Signal<TabContent | null> = computed(() => {
    const moduleId = this.failedModule();
    if (Object.isNull(moduleId))
      return null;
    const displayName = this.statuses.modules().find(t => t.id === moduleId)?.displayName ?? moduleId;
    const failure = new ModuleFailure(moduleId, displayName, ModuleState.Failed, Resources.pageLoadFailed, []);
    return new TabContent(ModuleFailureCardComponent, this.injector, { failure }, ContentPadding.Default, new ContentPaddingRef());
  });

  protected readonly owner: Signal<string> = computed(() => this.tab().name.slice(0, this.tab().name.indexOf(Resources.contributionSeparator)));
  protected readonly content: Signal<TabContent | null | undefined> = computed(() => this.isWaitingForPage() ? null : this.ready() ?? this.pageFailure() ?? this.loaded.value());
  protected readonly isPadded: Signal<boolean> = computed(() => {
    const value = this.content();
    return !Object.isNullOrUndefined(value) && (value.pagePadding.value() ?? value.padding) === ContentPadding.Default;
  });

  public readonly element: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  public readonly tab: InputSignal<Tab> = input.required<Tab>();
  public readonly isDocked: InputSignal<boolean> = input<boolean>(false);
  public readonly isShown: InputSignal<boolean> = input<boolean>(true);
  public readonly isLoaded: Signal<boolean> = computed(() => !this.isWaitingForPage() && (!Object.isNull(this.ready()) || this.loaded.hasValue()));

  public constructor() {
    afterRenderEffect({
      read: () => {
        const isAsked = this.tabFocus.content() === this.tab().key && this.isLoaded();
        untracked(() => this.follow(isAsked));
      }
    });
    afterRenderEffect({
      read: () => {
        const isAsked = this.isDocked() && this.isShown() && this.isLoaded() && !Object.isNull(this.growth.minimumOf(this.tab()));
        if (isAsked)
          untracked(() => this.growDock());
      }
    });
    const listening = new AbortController();
    this.element.addEventListener(Resources.keyDownEvent, event => this.leaveBand(event), { capture: true, signal: listening.signal });
    inject(DestroyRef).onDestroy(() => {
      listening.abort();
      this.changes.disconnect();
      this.tabFocus.forgetPage(this.element);
    });
  }

  public preparePage(tab: Tab, canWait: boolean): boolean {
    const match = this.host.findContribution(tab);
    if (Object.isNull(match))
      return false;
    if (Object.isNull(match.whenReady))
      return true;
    const waiting = this.isWaitingForPage;
    const errors = this.errors;
    const moduleId = match.context?.moduleId ?? tab.name.slice(0, tab.name.indexOf(Resources.contributionSeparator));
    const failed = (error: unknown): void => {
      waiting.set(false);
      errors.handleError(new PageReadinessFailedException(moduleId, error));
    };
    try {
      const answer = match.whenReady(tab.instance);
      if (!Object.isUndefined(answer)) {
        waiting.set(canWait);
        void Promise.resolve(answer).then(() => waiting.set(false), failed);
      }
    }
    catch (error) {
      failed(error);
    }
    return true;
  }

  public releasePage(): void {
    this.isWaitingForPage.set(false);
  }

  protected remember(event: FocusEvent): void {
    if (!(event.target instanceof HTMLElement))
      return;
    if (TabContentComponent.isInBand(event.target) && !Object.isNull(this.focused) && !TabContentComponent.isInBand(this.focused))
      this.beforeBand = this.focused;
    this.focused = event.target;
    this.tabFocus.notePage(this.tab(), this.element, event.target);
  }

  private leaveBand(event: KeyboardEvent): void {
    const target = event.target;
    if (event.key !== Resources.escapeKey || event.isComposing || event.ctrlKey || event.altKey || event.shiftKey || event.metaKey || !(target instanceof HTMLElement)
      || !TabContentComponent.isInBand(target) || TabContentComponent.isExpanded(target))
      return;
    event.preventDefault();
    const before = this.beforeBand;
    if (!Object.isNull(before) && this.element.contains(before) && !TabContentComponent.isInBand(before) && this.checker.isFocusable(before)) {
      before.focus({ preventScroll: true });
      if (this.element.ownerDocument.activeElement === before)
        return;
    }
    const first = [...this.element.querySelectorAll<HTMLElement>(Resources.tabbableSelector)]
      .find(t => !TabContentComponent.isInBand(t) && this.checker.isFocusable(t) && this.checker.isTabbable(t));
    if (Object.isUndefined(first))
      this.tabFocus.focus(this.tab());
    else
      first.focus({ preventScroll: true });
  }

  private static isExpanded(element: Element): boolean {
    if (element.getAttribute(Resources.ariaExpandedAttribute) !== Resources.trueValue)
      return false;
    const controlled = (element.getAttribute(Resources.ariaControlsAttribute) ?? String.empty).split(Resources.idListPattern).filter(id => id.length > 0);
    return controlled.length === 0 || controlled.some(id => !Object.isNull(element.ownerDocument.getElementById(id)));
  }

  private static isInBand(element: Element): boolean {
    return !Object.isNull(element.closest(Resources.viewToolbarBandSelector));
  }

  private follow(isAsked: boolean): void {
    this.changes.disconnect();
    if (isAsked && !this.tabFocus.enterContent(() => this.focusInside()))
      this.changes.observe(this.element, { childList: true, subtree: true });
  }

  private growDock(): void {
    const style = getComputedStyle(this.element);
    const width = this.element.clientWidth - Number.parseFloat(style.paddingLeft) - Number.parseFloat(style.paddingRight);
    const height = this.element.clientHeight - Number.parseFloat(style.paddingTop) - Number.parseFloat(style.paddingBottom);
    const rootSize = Number.parseFloat(getComputedStyle(this.element.ownerDocument.documentElement).fontSize);
    if (width > 0 && height > 0)
      this.growth.fit(this.tab(), new Bounds(0, 0, width / rootSize, height / rootSize));
  }

  private retry(): void {
    if (this.isRetrying)
      return;
    this.isRetrying = true;
    requestAnimationFrame(() => {
      this.isRetrying = false;
      if (this.tabFocus.isContentAsked(this.tab()))
        this.tabFocus.enterContent(() => this.focusInside());
    });
  }

  private focusInside(): boolean {
    if (!Object.isNull(this.focused) && this.element.contains(this.focused) && Object.isNull(this.focused.closest(Resources.behindWebViewSelector)))
      this.focused.focus({ preventScroll: true });
    if (!this.hasFocus())
      this.tabFocus.viewOf(this.tab())?.focus({ preventScroll: true });
    if (!this.hasFocus()) {
      const trap = this.focusTraps.create(this.element, true);
      trap.focusFirstTabbableElement({ preventScroll: true });
      trap.destroy();
      this.tabFocus.notePlaced(this.tab());
    }
    const isInside = this.hasFocus();
    if (isInside)
      this.tabFocus.settleContent(this.tab());
    return isInside;
  }

  private hasFocus(): boolean {
    return this.element.contains(this.element.ownerDocument.activeElement);
  }

  private findReady(tab: Tab): TabContent | null {
    const match = this.host.findContribution(tab);
    const component = Object.isNull(match) ? null : this.components.find(match.loadComponent);
    return Object.isNull(match) || Object.isNull(component) ? null : this.createContent(tab, match, component);
  }

  private async loadAsync(tab: Tab, signal: AbortSignal): Promise<TabContent | null> {
    this.failedModule.set(null);
    const match = this.host.findContribution(tab);
    if (Object.isNull(match)) {
      const failure = this.host.findFailure(tab);
      return Object.isNull(failure) ? null : new TabContent(ModuleFailureCardComponent, this.injector, { failure }, ContentPadding.Default, new ContentPaddingRef());
    }

    let component: Type<unknown>;
    try {
      component = await this.components.loadAsync(match.loadComponent);
    }
    catch (error) {
      return this.failLoad(match.context, error, signal);
    }
    return this.createContent(tab, match, component);
  }

  private createContent(tab: Tab, match: ContributionMatch, component: Type<unknown>): TabContent {
    const pagePadding = new ContentPaddingRef();
    const page = [{ provide: WindowPartTokens.contentPadding, useValue: pagePadding }, { provide: WindowPartTokens.shown, useValue: this.isShown },
      { provide: WindowPartTokens.activeDocument, useValue: this.isActiveDocument }, { provide: PageTokens.toolbarBand, useValue: TabContentComponent.bandOf(tab) }];
    if (Object.isNull(match.context))
      return new TabContent(component, Injector.create({ providers: page, parent: this.injector }), {}, match.padding, pagePadding);
    const injector = Injector.create({ providers: [{ provide: WindowPartTokens.context, useValue: match.context }, ...page], parent: this.injector });
    const inputs = tab instanceof DocumentTab || !Object.isUndefined(tab.instance) ? { instance: tab.instance, title: this.labels.of(tab).title } : {};
    return new TabContent(component, injector, inputs, match.padding, pagePadding);
  }

  private static bandOf(tab: Tab): ToolbarBandPage {
    const page = { [tab instanceof DocumentTab ? Resources.documentArgument : Resources.viewArgument]: tab.name };
    return new ToolbarBandPage(tab.name, Object.isUndefined(tab.instance) ? page : { ...page, [Resources.instanceArgument]: tab.instance });
  }

  private failLoad(context: WindowPartContext | null, error: unknown, signal: AbortSignal): null {
    this.errors.handleError(Object.isNull(context) ? error : new PageNotLoadedException(context.moduleId, error));
    if (!signal.aborted)
      this.failedModule.set(context?.moduleId ?? null);
    return null;
  }
}
