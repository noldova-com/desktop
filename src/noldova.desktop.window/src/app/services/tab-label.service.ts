/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Injectable, type WritableSignal, signal } from "@angular/core";

import "@noldova/context.core";
import type { IconName } from "@noldova/ui.components.angular";

import { Resources } from "../../resources.js";
import type { IDocumentUpdate } from "../interfaces/i-document-update.js";
import { DocumentHeading } from "../models/document-heading.js";
import { DocumentLook } from "../models/document-look.js";
import { KnownIcon } from "../models/known-icon.js";
import type { Tab } from "../models/layout/tab.js";
import { TabLabel } from "../models/layout/tab-label.js";
import type { ViewBadge } from "../models/view-badge.js";

@Injectable({ providedIn: "root" })
export class TabLabelService {
  private readonly labels: WritableSignal<ReadonlyMap<string, TabLabel>> = signal(new Map());
  private readonly absentDocuments: WritableSignal<ReadonlyMap<string, TabLabel>> = signal(new Map());
  private readonly titles: WritableSignal<ReadonlyMap<string, string>> = signal(new Map());
  private readonly icons: WritableSignal<ReadonlyMap<string, IconName>> = signal(new Map());
  private readonly breadcrumbs: WritableSignal<ReadonlyMap<string, readonly string[]>> = signal(new Map());
  private readonly breadcrumbIcons: WritableSignal<ReadonlyMap<string, string>> = signal(new Map());
  private readonly badges: WritableSignal<ReadonlyMap<string, ViewBadge>> = signal(new Map());
  private readonly working: WritableSignal<ReadonlySet<string>> = signal(new Set());
  private readonly waiting: WritableSignal<ReadonlySet<string>> = signal(new Set());
  private readonly notes: WritableSignal<ReadonlyMap<string, string>> = signal(new Map());
  private readonly looks: WritableSignal<ReadonlyMap<string, readonly [Tab, DocumentLook]>> = signal(new Map());
  private readonly awaitedTitles: Set<string> = new Set();
  private readonly awaitedPictures: Set<string> = new Set();

  public register(name: string, label: TabLabel): void {
    this.labels.update(t => new Map([...t, [name, label]]));
  }

  public setAbsentDocuments(labels: ReadonlyMap<string, TabLabel>): void {
    this.absentDocuments.set(labels);
  }

  public setBadge(view: string, badge: ViewBadge | null): void {
    this.badges.update(t => new Map([...t].filter(([name]) => name !== view).concat(Object.isNull(badge) ? [] : [[view, badge]])));
  }

  public badgeOf(tab: Tab): ViewBadge | null {
    return tab.isMovable ? this.badges().get(tab.name) ?? null : null;
  }

  public setWorking(tabKey: string, isWorking: boolean): void {
    this.working.update(t => new Set([...t].filter(u => u !== tabKey).concat(isWorking ? [tabKey] : [])));
  }

  public isWorking(tab: Tab): boolean {
    return this.working().has(tab.key);
  }

  public setWaiting(tabKey: string, isWaiting: boolean): void {
    this.waiting.update(t => new Set([...t].filter(u => u !== tabKey).concat(isWaiting ? [tabKey] : [])));
  }

  public isWaiting(tab: Tab): boolean {
    return this.waiting().has(tab.key);
  }

  public setNote(tabKey: string, note: string | null): void {
    this.notes.update(t => new Map([...t].filter(([key]) => key !== tabKey).concat(Object.isNull(note) ? [] : [[tabKey, note]])));
  }

  public noteOf(tab: Tab): string | null {
    return this.notes().get(tab.key) ?? null;
  }

  public awaitLabels(tabs: readonly Tab[]): () => void {
    for (const { key } of tabs) {
      this.awaitedTitles.add(key);
      this.awaitedPictures.add(key);
    }
    return () => {
      for (const { key } of tabs) {
        this.awaitedTitles.delete(key);
        this.awaitedPictures.delete(key);
      }
    };
  }

  public awaitsTitle(tab: Tab): boolean {
    return this.awaitedTitles.has(tab.key);
  }

  public bring(tab: Tab, title: string, look: DocumentLook): void {
    if (this.awaitedTitles.has(tab.key))
      this.setTitle(tab, title);
    if (this.awaitedPictures.has(tab.key))
      this.setLook(tab, this.lookOf(tab).withPictureOf(look));
  }

  public changeLook(tab: Tab, from: DocumentLook, change: IDocumentUpdate): void {
    this.setLook(tab, from.updated(change));
    if (DocumentLook.changesPicture(change))
      this.awaitedPictures.delete(tab.key);
  }

  public setLook(tab: Tab, look: DocumentLook): void {
    this.looks.update(t => new Map([...t, [tab.key, [tab, look]]]));
  }

  public lookOf(tab: Tab): DocumentLook {
    return this.looks().get(tab.key)?.[1] ?? DocumentLook.none;
  }

  public dropLooks(isDropped: (tab: Tab) => boolean): void {
    if ([...this.looks().values()].some(([tab]) => isDropped(tab)))
      this.looks.update(t => new Map([...t].filter(([, [tab]]) => !isDropped(tab))));
  }

  public setTitle(tab: Tab, title: string): void {
    this.awaitedTitles.delete(tab.key);
    this.titles.update(t => new Map([...t, [tab.key, title]]));
  }

  public titleOf(tab: Tab): string | null {
    return this.titles().get(tab.key) ?? null;
  }

  public setIcon(tab: Tab, icon: string): void {
    const known = KnownIcon.of(icon);
    this.icons.update(t => Object.isNull(known) ? new Map([...t].filter(([key]) => key !== tab.key)) : new Map([...t, [tab.key, known]]));
  }

  public forget(tabKey: string): void {
    this.titles.update(t => new Map([...t].filter(([key]) => key !== tabKey)));
    this.icons.update(t => new Map([...t].filter(([key]) => key !== tabKey)));
    this.breadcrumbs.update(t => new Map([...t].filter(([key]) => key !== tabKey)));
    this.breadcrumbIcons.update(t => new Map([...t].filter(([key]) => key !== tabKey)));
  }

  public setHeading(tab: Tab, heading: DocumentHeading): void {
    this.setTitle(tab, heading.title);
    this.setBreadcrumb(tab, heading);
  }

  public setBreadcrumb(tab: Tab, heading: DocumentHeading): void {
    this.breadcrumbs.update(t => new Map([...t, [tab.key, heading.breadcrumb]]));
    this.breadcrumbIcons.update(t => new Map([...t].filter(([key]) => key !== tab.key).concat(Object.isNull(heading.icon) ? [] : [[tab.key, heading.icon]])));
  }

  public headingOf(tab: Tab): DocumentHeading {
    return new DocumentHeading(this.of(tab).title, this.breadcrumbs().get(tab.key) ?? [], this.breadcrumbIcons().get(tab.key) ?? null);
  }

  public of(tab: Tab): TabLabel {
    const absent = this.absentDocuments().get(tab.name);
    const label = absent ?? this.labels().get(tab.name);
    const title = this.titles().get(tab.key);
    if (!Object.isUndefined(title))
      return new TabLabel(title, this.icons().get(tab.key) ?? label?.icon ?? (tab.isMovable ? Resources.viewGlyph : Resources.documentGlyph));
    if (!Object.isUndefined(label))
      return Object.isUndefined(tab.instance) || label === absent ? label : new TabLabel(Resources.formatTabInstanceTitle(label.title, tab.instance), label.icon);
    return new TabLabel(tab.instance ?? tab.name, tab.isMovable ? Resources.viewGlyph : Resources.documentGlyph);
  }
}
