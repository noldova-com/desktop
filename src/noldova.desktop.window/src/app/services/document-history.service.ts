/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ErrorHandler, Injectable, type Signal, type WritableSignal, computed, effect, inject, signal, untracked } from "@angular/core";

import type { IDocumentPlacesOptions } from "../interfaces/i-document-places-options.js";
import { DocumentPlace } from "../models/document-place.js";
import { DocumentTab } from "../models/layout/document-tab.js";
import type { Layout } from "../models/layout/layout.js";
import type { Tab } from "../models/layout/tab.js";
import type { ViewRegistry } from "../models/layout/view-registry.js";
import { PlaceListener } from "../models/place-listener.js";
import { ViewPlace } from "../models/view-place.js";
import { Resources } from "../../resources.js";
import { LayoutService } from "./layout.service.js";
import { ViewInstancesService } from "./view-instances.service.js";

@Injectable({ providedIn: "root" })
export class DocumentHistoryService {
  private readonly layout: LayoutService = inject(LayoutService);
  private readonly views: ViewInstancesService = inject(ViewInstancesService);
  private readonly errors: ErrorHandler = inject(ErrorHandler);
  private readonly entries: WritableSignal<readonly (DocumentTab | DocumentPlace | ViewPlace)[]> = signal([]);
  private readonly index: WritableSignal<number> = signal(-1);
  private readonly listeners: WritableSignal<ReadonlyMap<string, readonly PlaceListener[]>> = signal(new Map());
  private readonly activeDocument: Signal<Tab | null> = computed(() => this.layout.layout().documents.active, { equal: (a, b) => a?.key === b?.key });
  private lastActive: Tab | null = null;
  private visit: number = 0;
  private arrivingVisit: number | null = null;
  private readonly arrivals: Map<number, DocumentPlace> = new Map<number, DocumentPlace>();

  public readonly canGoBack: Signal<boolean> = computed(() => !Object.isNull(this.nearest(-1)));
  public readonly canGoForward: Signal<boolean> = computed(() => !Object.isNull(this.nearest(1)));

  public constructor() {
    effect(() => {
      this.activeDocument();
      untracked(() => this.follow());
    });
  }

  public go(step: number): void {
    this.follow();
    this.refresh(this.lastActive);
    this.travel(step);
  }

  public recordPlace(place: DocumentPlace | ViewPlace): void {
    const hasChanged = this.follow();
    const isShown = (): boolean => place.equals(this.entries()[this.index()]);
    if (!this.isKnown(place) || (place instanceof ViewPlace && isShown()))
      return;
    if (!hasChanged || !DocumentHistoryService.isOf(place, this.lastActive))
      this.noteOrigin(place);
    if (!isShown())
      this.record(place);
  }

  public onPlaceShown(name: string, show: (place: string, instance: string | null) => unknown, options: IDocumentPlacesOptions): () => void {
    const registration = new PlaceListener(show, options);
    this.listeners.update(t => new Map(t).set(name, [...t.get(name) ?? [], registration]));
    return () => this.listeners.update(t => {
      const listeners = new Map(t);
      const registrations = listeners.get(name) ?? [];
      if (!registrations.includes(registration))
        return t;
      const kept = registrations.filter(u => u !== registration);
      if (kept.length === 0)
        listeners.delete(name);
      else
        listeners.set(name, kept);
      return listeners;
    });
  }

  public forget(tab: DocumentTab): void {
    this.withdraw(t => t.tab.equals(tab));
    this.remove(t => DocumentHistoryService.isOf(t, tab));
  }

  public forgetPlace(place: DocumentPlace | ViewPlace): void {
    this.withdraw(t => t.equals(place));
    const current = this.entries()[this.index()];
    if (place instanceof DocumentPlace && place.equals(current))
      this.replaceCurrent(place.tab);
    this.remove(t => place.equals(t));
  }

  public dropPlaces(isDropped: (tab: Tab) => boolean): void {
    this.withdraw(t => isDropped(t.tab));
    this.entries.update(t => t.map(u => u instanceof DocumentPlace && isDropped(u.tab) ? u.tab : u));
    this.remove(t => t instanceof ViewPlace && isDropped(t.tab));
  }

  private static isOf(entry: DocumentTab | DocumentPlace | ViewPlace | undefined, tab: Tab | null): boolean {
    return (entry instanceof DocumentPlace ? entry.tab : entry instanceof DocumentTab ? entry : null)?.equals(tab) ?? false;
  }

  private follow(): boolean {
    const active = this.activeDocument();
    if (active?.key === this.lastActive?.key)
      return false;
    this.refresh(this.lastActive);
    this.lastActive = active;
    this.visit++;
    if (active instanceof DocumentTab && !DocumentHistoryService.isOf(this.entries()[this.index()], active))
      this.record(active);
    return true;
  }

  private refresh(tab: Tab | null): void {
    const current = this.entries()[this.index()];
    if (!DocumentHistoryService.isOf(current, tab) || this.arrivingVisit === this.visit)
      return;
    const here = this.currentPlaceOf(tab);
    if (Object.isNull(here) || this.isNear(here, current))
      return;
    this.replaceCurrent(here);
    this.joinNeighbours();
  }

  private noteOrigin(place: DocumentPlace | ViewPlace): void {
    this.refresh(this.lastActive);
    const current = this.entries()[this.index()];
    if (!DocumentHistoryService.isOf(place, this.lastActive) || DocumentHistoryService.isOf(current, this.lastActive))
      return;
    const here = this.currentPlaceOf(this.lastActive);
    if (!Object.isNull(here))
      this.record(here);
  }

  private withdraw(isWithdrawn: (place: DocumentPlace) => boolean): void {
    for (const [visit, place] of this.arrivals)
      if (isWithdrawn(place))
        this.arrivals.delete(visit);
  }

  private record(entry: DocumentTab | DocumentPlace | ViewPlace): void {
    this.visit++;
    this.withdraw(t => t.equals(entry));
    const current = this.entries()[this.index()];
    if (this.isNear(entry, current)) {
      this.replaceCurrent(entry);
      this.joinNeighbours();
      return;
    }
    const isTitled = entry instanceof DocumentPlace && current instanceof DocumentTab && current.equals(entry.tab);
    const kept = [...this.entries().slice(0, this.index() + (isTitled ? 0 : 1)), entry].slice(-Resources.documentHistoryLimit);
    this.entries.set(kept);
    this.index.set(kept.length - 1);
    this.joinNeighbours();
  }

  private remove(isRemoved: (entry: DocumentTab | DocumentPlace | ViewPlace) => boolean): void {
    const entries = this.entries();
    this.index.set(entries.slice(0, this.index() + 1).filter(t => !isRemoved(t)).length - 1);
    this.entries.set(entries.filter(t => !isRemoved(t)));
  }

  private replaceCurrent(entry: DocumentTab | DocumentPlace | ViewPlace): void {
    this.entries.update(t => t.map((u, index) => index === this.index() ? entry : u));
  }

  private joinNeighbours(): void {
    const index = this.index();
    const entries = this.entries();
    const current = entries[index];
    const isJoined = (at: number): boolean => this.isNear(current, entries[at]);
    const [joinsBefore, joinsAfter] = [isJoined(index - 1), isJoined(index + 1)];
    this.entries.set(entries.filter((_, at) => !(joinsBefore && at === index - 1) && !(joinsAfter && at === index + 1)));
    this.index.set(joinsBefore ? index - 1 : index);
  }

  private travel(step: number): boolean {
    const nearest = this.nearest(step);
    if (Object.isNull(nearest))
      return false;
    const [index, entry] = nearest;
    this.visit++;
    this.index.set(index);
    if (entry instanceof ViewPlace)
      this.showView(entry);
    else
      this.showDocument(entry, step);
    return true;
  }

  private showView(place: ViewPlace): void {
    this.views.show(place.tab);
    this.lastActive = this.activeDocument();
    for (const listener of this.listenersOf(place.view))
      this.ask(() => listener.show(place.place, place.instance));
  }

  private showDocument(entry: DocumentTab | DocumentPlace, step: number): void {
    const tab = entry instanceof DocumentPlace ? entry.tab : entry;
    if (this.layout.layout().isOpen(tab))
      this.layout.activate(tab);
    else
      this.layout.openDocument(tab, true);
    this.lastActive = this.activeDocument();
    if (entry instanceof DocumentPlace)
      void this.arriveAsync(entry, step, this.visit);
  }

  private async arriveAsync(place: DocumentPlace, step: number, visit: number): Promise<void> {
    this.arrivingVisit = visit;
    this.withdraw(t => t.equals(place));
    this.arrivals.set(visit, place);
    const answers = await Promise.all(this.listenersOf(place.document).map(t => this.askAsync(() => t.show(place.place, place.instance))));
    if (this.arrivingVisit === visit)
      this.arrivingVisit = null;
    if (!this.arrivals.delete(visit) || !answers.includes(false))
      return;
    this.follow();
    if (visit === this.visit)
      this.goOn(place, step);
    else
      this.forgetPlace(place);
  }

  private goOn(place: DocumentPlace, step: number): void {
    const entries = this.entries();
    const before = entries.slice(0, this.index()).filter(t => !place.equals(t));
    const after = entries.slice(this.index() + 1).filter(t => !place.equals(t));
    this.entries.set([...before, ...after]);
    this.index.set(step < 0 ? before.length : before.length - 1);
    if (this.travel(step) || DocumentHistoryService.isOf(this.entries()[this.index()], place.tab))
      return;
    this.entries.set([...before, place.tab, ...after]);
    this.index.set(before.length);
  }

  private nearest(step: number): readonly [number, DocumentTab | DocumentPlace | ViewPlace] | null {
    const layout = this.layout.layout();
    const registry = this.layout.registry();
    const all = this.entries();
    const active = all[this.index()] instanceof ViewPlace ? null : layout.documents.active;
    const entries = [...all.entries()];
    const candidates = step < 0 ? entries.slice(0, Math.max(this.index(), 0)).reverse() : entries.slice(this.index() + 1);
    return candidates.find(([, t]) => this.isAvailable(t, layout, registry) && (this.hasOwnPlace(t) || !DocumentHistoryService.isOf(t, active))) ?? null;
  }

  private hasOwnPlace(entry: DocumentTab | DocumentPlace | ViewPlace): boolean {
    return entry instanceof ViewPlace || (entry instanceof DocumentPlace && this.listeners().has(entry.document));
  }

  private isAvailable(entry: DocumentTab | DocumentPlace | ViewPlace, layout: Layout, registry: ViewRegistry): boolean {
    if (entry instanceof ViewPlace)
      return this.listeners().has(entry.view) && (Object.isNull(entry.instance) || layout.isOpen(entry.tab));
    const tab = entry instanceof DocumentPlace ? entry.tab : entry;
    return registry.hasDocument(tab.name) || (layout.isOpen(tab) && tab.isAvailable(registry));
  }

  private isKnown(place: DocumentPlace | ViewPlace): boolean {
    return place instanceof ViewPlace || this.layout.layout().isOpen(place.tab) || this.entries().some(t => DocumentHistoryService.isOf(t, place.tab));
  }

  private isNear(entry: DocumentTab | DocumentPlace | ViewPlace | undefined, other: DocumentTab | DocumentPlace | ViewPlace | undefined): boolean {
    if (!(entry instanceof DocumentPlace) || !(other instanceof DocumentPlace) || !entry.tab.equals(other.tab))
      return false;
    return entry.place === other.place || this.listenersOf(entry.document).some(t => this.ask(() => t.options.isNear?.(entry.place, other.place)) === true);
  }

  private currentPlaceOf(tab: Tab | null): DocumentPlace | null {
    const instance = tab?.instance;
    if (!(tab instanceof DocumentTab) || Object.isUndefined(instance))
      return null;
    for (const listener of this.listenersOf(tab.name)) {
      const place = this.ask(() => listener.options.currentPlace?.(instance));
      if (!Object.isUndefined(place) && !String.isNullOrWhitespace(place))
        return new DocumentPlace(tab.name, instance, place);
    }
    return null;
  }

  private listenersOf(name: string): readonly PlaceListener[] {
    return this.listeners().get(name) ?? [];
  }

  private ask<T>(question: () => T): T | undefined {
    try {
      return question();
    }
    catch (error) {
      this.errors.handleError(error);
      return undefined;
    }
  }

  private async askAsync(question: () => unknown): Promise<unknown> {
    try {
      return await question();
    }
    catch (error) {
      this.errors.handleError(error);
      return undefined;
    }
  }
}
