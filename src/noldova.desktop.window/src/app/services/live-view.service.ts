/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ApplicationRef, ChangeDetectorRef, DestroyRef, EnvironmentInjector, Injectable, type Signal, type WritableSignal, afterNextRender,
  afterRenderEffect, createComponent, effect, inject, signal, untracked } from "@angular/core";

import "@noldova/context.core";

import { TabContentComponent } from "../components/tab-content/tab-content.component.js";
import type { Layout } from "../models/layout/layout.js";
import type { Tab } from "../models/layout/tab.js";
import { LiveView } from "../models/live-view.js";
import { LayoutService } from "./layout.service.js";
import { Resources } from "../../resources.js";

declare global {
  var desktopTabHoldLimit: number | undefined;
}

@Injectable({ providedIn: "root" })
export class LiveViewService {
  private readonly application: ApplicationRef = inject(ApplicationRef);
  private readonly environment: EnvironmentInjector = inject(EnvironmentInjector);
  private readonly layout: LayoutService = inject(LayoutService);
  private readonly views: Map<string, LiveView> = new Map();
  private readonly closed: Set<LiveView> = new Set();
  private readonly leaveListeners: Set<(tab: Tab) => void> = new Set();
  private readonly enterListeners: Set<(tab: Tab, element: HTMLElement) => void> = new Set();
  private readonly painted: Set<string> = new Set();
  private readonly held: Map<HTMLElement, LiveView> = new Map();
  private readonly left: Map<HTMLElement, LiveView> = new Map();
  private readonly limits: Map<HTMLElement, ReturnType<typeof setTimeout>> = new Map();
  private readonly destroyedValue: WritableSignal<number> = signal(0);
  private readonly shownValue: WritableSignal<ReadonlySet<string>> = signal(new Set());
  private readonly heldModules: WritableSignal<ReadonlySet<string>> = signal(new Set());
  private readonly requestedValue: WritableSignal<readonly Tab[]> = signal([]);

  public readonly destroyed: Signal<number> = this.destroyedValue.asReadonly();
  public readonly shownTabs: Signal<ReadonlySet<string>> = this.shownValue.asReadonly();
  public readonly requestedTabs: Signal<readonly Tab[]> = this.requestedValue.asReadonly();

  public constructor() {
    effect(() => {
      const layout = this.layout.layout();
      untracked(() => {
        for (const view of this.views.values()) {
          view.readScrollOffsets();
          if (!layout.isOpen(view.tab))
            this.closed.add(view);
        }
        this.removeWhere(t => (Object.isNull(t.slot) || t.isConcealed) && this.closed.has(t) && !this.isKept(t));
        this.dropRequests(t => !this.isOpening(t));
        if ([...this.closed].some(t => layout.isOpen(t.tab)))
          this.destroyedValue.update(t => t + 1);
      });
    });
    effect(() => {
      this.layout.frozen();
      untracked(() => this.applyFrozen());
    });
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(this.layout.onChange((from, to) => {
      this.endClosed(from, to);
      this.keepMoving(from, to);
    }));
    destroyRef.onDestroy(() => this.removeWhere(() => true));
  }

  public applyFrozen(): void {
    for (const view of this.views.values())
      view.freeze(this.isFrozen(view.tab));
  }

  public holdModules(moduleIds: ReadonlySet<string>): void {
    this.heldModules.set(moduleIds);
    untracked(() => this.applyFrozen());
  }

  public onLeave(listener: (tab: Tab) => void): () => void {
    this.leaveListeners.add(listener);
    return () => this.leaveListeners.delete(listener);
  }

  public onEnter(listener: (tab: Tab, element: HTMLElement) => void): () => void {
    this.enterListeners.add(listener);
    return () => this.enterListeners.delete(listener);
  }

  public isMoving(tab: Tab): boolean {
    return this.views.get(tab.key)?.isWaiting === true;
  }

  public prepareLeave(tab: Tab): void {
    for (const listener of [...this.leaveListeners])
      listener(tab);
  }

  public show(tab: Tab, slot: HTMLElement, isDocked: boolean): TabContentComponent {
    const known = this.views.get(tab.key);
    if (!Object.isUndefined(known) && this.closed.has(known) && this.layout.layout().isOpen(tab))
      this.remove(known);
    const view = this.views.get(tab.key) ?? this.create(tab, this.left.has(slot));
    view.ref.setInput(Resources.tabInput, tab);
    view.ref.setInput(Resources.dockedInput, isDocked);
    if (view.slot === slot && !view.isConcealed)
      return view.ref.instance;
    const from = view.slot;
    this.forget(view);
    if (!slot.isConnected)
      this.endMove(view);
    if (view.isConcealed)
      LiveViewService.changesOf(view).reattach();
    if (view.slot === slot)
      view.reveal();
    else {
      if (!Object.isNull(view.slot)) {
        if (!view.isWaiting)
          this.prepareLeave(tab);
        view.leave();
      }
      if (!view.isWaiting)
        for (const listener of [...this.enterListeners])
          listener(tab, view.element);
      view.enter(slot);
    }
    if (from !== slot)
      this.cover(from);
    view.ref.setInput(Resources.shownInput, true);
    this.mark(tab.key, true);
    this.hold(slot, view);
    view.ref.changeDetectorRef.markForCheck();
    afterNextRender({ earlyRead: () => view.place(), mixedReadWrite: () => view.restore() }, { injector: this.environment });
    return view.ref.instance;
  }

  public request(tab: Tab): void {
    const view = this.views.get(tab.key);
    if (this.isOpening(tab) && (Object.isUndefined(view) || this.closed.has(view)))
      this.requestedValue.update(t => t.some(u => u.equals(tab)) ? t : [...t, tab]);
  }

  public withdraw(tab: Tab): void {
    this.dropRequests(t => t.equals(tab));
  }

  public prepare(tab: Tab, slot: HTMLElement, isDocked: boolean): void {
    if (this.views.has(tab.key))
      return;
    const view = this.create(tab, false);
    view.ref.setInput(Resources.tabInput, tab);
    view.ref.setInput(Resources.dockedInput, isDocked);
    view.ref.setInput(Resources.shownInput, false);
    view.enter(slot);
    view.conceal();
    this.cover(slot);
    view.ref.changeDetectorRef.markForCheck();
  }

  public hide(tab: Tab, slot: HTMLElement): void {
    const view = this.views.get(tab.key);
    if (Object.isUndefined(view) || view.slot !== slot || view.isConcealed)
      return;
    view.conceal();
    view.ref.instance.releasePage();
    this.cover(slot);
    this.mark(tab.key, false);
    view.ref.setInput(Resources.shownInput, false);
    LiveViewService.changesOf(view).detach();
    this.left.set(slot, view);
    afterNextRender(() => {
      if (this.left.get(slot) === view)
        this.left.delete(slot);
      this.removeClosed(view);
    }, { injector: this.environment });
  }

  public paint(key: string, isPainted: boolean): void {
    if (this.painted.has(key) === isPainted)
      return;
    if (isPainted)
      this.painted.add(key);
    else
      this.painted.delete(key);
    this.cover(this.views.get(key)?.slot ?? null);
  }

  public destroy(owns: (tab: Tab) => boolean): void {
    this.dropRequests(owns);
    this.removeWhere(t => owns(t.tab));
  }

  private isFrozen(tab: Tab): boolean {
    return this.layout.frozen().has(tab.key) || this.heldModules().has(tab.name.slice(0, tab.name.indexOf(Resources.contributionSeparator)));
  }

  private endClosed(from: Layout, to: Layout): void {
    const isEnding = (tab: Tab): boolean => from.isOpen(tab) && !to.isOpen(tab);
    for (const view of this.views.values())
      if (isEnding(view.tab))
        this.closed.add(view);
    this.dropRequests(isEnding);
  }

  private keepMoving(from: Layout, to: Layout): void {
    const kept = from.groups.map(t => t.id).filter(t => !Object.isNull(to.group(t)));
    const isReordered = to.groups.map(t => t.id).filter(t => !Object.isNull(from.group(t))).join() !== kept.join();
    const moving = [...this.views.values()].filter(t => !this.closed.has(t) && to.isOpen(t.tab) && (isReordered || from.groupOf(t.tab)?.id !== to.groupOf(t.tab)?.id));
    for (const view of moving)
      view.wait();
    if (moving.some(t => t.isWaiting))
      afterNextRender({ mixedReadWrite: () => moving.forEach(t => this.settleMove(t)) }, { injector: this.environment });
  }

  private settleMove(view: LiveView): void {
    const slot = view.slot;
    if (Object.isNull(slot) || !view.isWaiting)
      return;
    if (!slot.isConnected) {
      this.endMove(view);
      return;
    }
    view.enter(slot);
    if (view.isConcealed)
      return;
    view.place();
    view.restore();
  }

  private endMove(view: LiveView): void {
    if (!view.isWaiting)
      return;
    this.prepareLeave(view.tab);
    view.stopWaiting();
  }

  private isOpening(tab: Tab): boolean {
    return this.layout.layout().isOpen(tab) || this.layout.waitsToOpen(tab);
  }

  private dropRequests(test: (tab: Tab) => boolean): void {
    this.requestedValue.update(t => t.some(test) ? t.filter(u => !test(u)) : t);
  }

  private removeWhere(test: (view: LiveView) => boolean): void {
    const doomed = [...this.views.values()].filter(test);
    for (const view of doomed)
      this.remove(view);
    if (doomed.length > 0)
      this.destroyedValue.update(t => t + 1);
  }

  private create(tab: Tab, canWait: boolean): LiveView {
    const view = new LiveView(tab, createComponent(TabContentComponent, { environmentInjector: this.environment }));
    view.freeze(untracked(() => this.isFrozen(tab)));
    this.views.set(tab.key, view);
    this.withdraw(tab);
    let isPrepared = untracked(() => view.ref.instance.preparePage(tab, canWait));
    this.application.attachView(view.ref.hostView);
    const load = afterRenderEffect({
      write: () => {
        if (view.ref.instance.isLoaded())
          untracked(() => {
            if (!isPrepared)
              isPrepared = view.ref.instance.preparePage(tab, false);
            for (const [slot, kept] of [...this.held])
              this.settle(slot, kept);
          });
      }
    }, { injector: this.environment });
    view.ref.onDestroy(() => load.destroy());
    return view;
  }

  private hold(slot: HTMLElement, view: LiveView): void {
    const left = this.left.get(slot);
    const before = this.held.get(slot);
    if (!view.ref.instance.isLoaded() && !Object.isUndefined(left)) {
      const kept = before ?? left;
      clearTimeout(this.limits.get(slot));
      this.held.set(slot, kept);
      this.limits.set(slot, setTimeout(() => this.drop(slot, kept), LiveViewService.holdLimit()));
      this.mark(kept.tab.key, true);
    }
    else {
      view.ref.instance.releasePage();
      if (!Object.isUndefined(before))
        this.settle(slot, before);
    }
    this.cover(slot);
  }

  private forget(view: LiveView): void {
    for (const [place, other] of [...this.held])
      if (other === view)
        this.release(place, other);
    for (const [place, other] of [...this.left])
      if (other === view)
        this.left.delete(place);
  }

  private settle(slot: HTMLElement, kept: LiveView): void {
    if (![...this.views.values()].some(t => t.slot === slot && !t.isConcealed && !t.ref.instance.isLoaded()))
      this.drop(slot, kept);
  }

  private drop(slot: HTMLElement, kept: LiveView): void {
    this.release(slot, kept);
    this.removeClosed(kept);
  }

  private release(slot: HTMLElement, kept: LiveView): void {
    clearTimeout(this.limits.get(slot));
    this.limits.delete(slot);
    this.held.delete(slot);
    for (const view of this.views.values())
      if (view.slot === slot && !view.isConcealed)
        view.ref.instance.releasePage();
    this.mark(kept.tab.key, false);
    this.cover(slot);
  }

  private isKept(view: LiveView): boolean {
    return [...this.left.values(), ...this.held.values()].includes(view);
  }

  private removeClosed(view: LiveView): void {
    if (this.closed.has(view) && view.isConcealed && !this.isKept(view))
      this.removeWhere(t => t === view);
  }

  private static holdLimit(): number {
    const limit = globalThis.desktopTabHoldLimit;
    return Object.isUndefined(limit) ? Resources.tabHoldLimit : limit;
  }

  private static changesOf(view: LiveView): ChangeDetectorRef {
    return view.ref.injector.get(ChangeDetectorRef);
  }

  private mark(key: string, isShown: boolean): void {
    if (this.shownValue().has(key) === isShown)
      return;
    const shown = new Set(this.shownValue());
    if (isShown)
      shown.add(key);
    else
      shown.delete(key);
    this.shownValue.set(shown);
  }

  private cover(slot: HTMLElement | null): void {
    if (Object.isNull(slot))
      return;
    const views = [...this.views.values()].filter(t => t.slot === slot);
    const isPainting = views.some(t => t.isConcealed && this.painted.has(t.tab.key));
    const kept = this.held.get(slot);
    for (const view of views) {
      view.element.classList.toggle(Resources.paintedTabContentClass, view.isConcealed && (this.painted.has(view.tab.key) || view === kept));
      view.element.classList.toggle(Resources.coveringTabContentClass, isPainting && (Object.isUndefined(kept) ? !view.isConcealed : view === kept));
    }
  }

  private remove(view: LiveView): void {
    const slot = view.slot;
    this.views.delete(view.tab.key);
    this.closed.delete(view);
    this.forget(view);
    this.mark(view.tab.key, false);
    view.dispose();
    view.element.remove();
    view.ref.destroy();
    this.cover(slot);
  }
}
