/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DOCUMENT } from "@angular/common";
import { DestroyRef, ErrorHandler, Injectable, Injector, type Signal, type WritableSignal, computed, inject, signal } from "@angular/core";

import "@noldova/context.core";
import { type JsonObject, JsonReader, type JsonValue } from "@noldova/context.json";
import { type WebViewSleepAnswer, WindowAction } from "@noldova/desktop.protocol";

import { Resources } from "../../resources.js";
import { TabSetColor } from "../enums/tab-set-color.js";
import type { IArrivingTab } from "../interfaces/i-arriving-tab.js";
import type { ITabCarrier } from "../interfaces/i-tab-carrier.js";
import type { ITabMovePlace } from "../interfaces/i-tab-move-place.js";
import { CommandContribution } from "../models/command-contribution.js";
import { Confirmation } from "../models/confirmation.js";
import { DocumentLook } from "../models/document-look.js";
import { DocumentTab } from "../models/layout/document-tab.js";
import type { DropTarget } from "../models/layout/drop-target.js";
import { Layout } from "../models/layout/layout.js";
import type { Tab } from "../models/layout/tab.js";
import { TabSet } from "../models/layout/tab-set.js";
import { TabSets } from "../models/layout/tab-sets.js";
import { WindowPoint } from "../models/window-point.js";
import { ConfirmationService } from "./confirmation.service.js";
import { DocumentHistoryService } from "./document-history.service.js";
import { DocumentInstancesService } from "./document-instances.service.js";
import { LayoutService } from "./layout.service.js";
import { PreloadBridgeService } from "./preload-bridge.service.js";
import { TabDragService } from "./tab-drag.service.js";
import { TabLabelService } from "./tab-label.service.js";
import { TabSetService } from "./tab-set.service.js";
import { WebViewService } from "./web-view.service.js";

@Injectable({ providedIn: "root" })
export class TabMoveService implements ITabCarrier {
  private readonly document: Document = inject(DOCUMENT);
  private readonly bridge: PreloadBridgeService = inject(PreloadBridgeService);
  private readonly layout: LayoutService = inject(LayoutService);
  private readonly labels: TabLabelService = inject(TabLabelService);
  private readonly drags: TabDragService = inject(TabDragService);
  private readonly sets: TabSetService = inject(TabSetService);
  private readonly injector: Injector = inject(Injector);
  private readonly instances: DocumentInstancesService = inject(DocumentInstancesService);
  private readonly history: DocumentHistoryService = inject(DocumentHistoryService);
  private readonly errors: ErrorHandler = inject(ErrorHandler);
  private readonly questions: ConfirmationService = inject(ConfirmationService);
  private readonly listeners: WritableSignal<ReadonlyMap<string, (instance: string) => Promise<void>>> = signal(new Map());
  private readonly movable: Signal<ReadonlySet<string>> = computed(() => new Set(this.listeners().keys()));
  private readonly ending: AbortController = new AbortController();
  private isMoving: boolean = false;

  public readonly commands: readonly CommandContribution[] = [
    new CommandContribution(Resources.moveTabToWindowCommand, Resources.moveTabToWindowTitle, Resources.newWindowGlyph, null, t => this.moveByCommandAsync(t), t => this.canMoveByCommand(t), null,
      t => this.canMoveByCommand(t), true)
  ];

  public constructor() {
    this.drags.follow(this);
    const releases = [
      this.bridge.onTabsOver((point, isSet) => void this.drags.showArriving(new DocumentTab(Resources.arrivingTab, Resources.arrivingTab), point, isSet)),
      this.bridge.onTabsArrived(t => this.isFree(t), t => this.arrive(t))
    ];
    inject(DestroyRef).onDestroy(() => {
      this.ending.abort();
      for (const release of releases)
        release();
    });
  }

  private get webViews(): WebViewService {
    return this.injector.get(WebViewService);
  }

  public onLeaving(document: string, listener: (instance: string) => Promise<void>): () => void {
    this.listeners.update(t => new Map(t).set(document, listener));
    return () => this.listeners.update(t => new Map([...t].filter(([name, own]) => name !== document || own !== listener)));
  }

  public canCarry(tabs: readonly Tab[]): boolean {
    return this.bridge.isManyWindows && !this.isMoving && tabs.length > 0 && tabs.every(t => t instanceof DocumentTab && !Object.isUndefined(t.instance) && this.movable().has(t.name));
  }

  public over(point: WindowPoint | null, setId: string | null): void {
    this.bridge.dragTabsAsync(point, !Object.isNull(setId)).catch((error: unknown) => this.errors.handleError(error));
  }

  public drop(tabs: readonly Tab[], setId: string | null, point: WindowPoint, grab: WindowPoint): void {
    this.dropAsync(tabs, setId, point, grab).catch((error: unknown) => this.errors.handleError(error));
  }

  private async dropAsync(tabs: readonly Tab[], setId: string | null, point: WindowPoint, grab: WindowPoint): Promise<void> {
    const isOverOther = await this.bridge.dragTabsAsync(point, !Object.isNull(setId));
    if (isOverOther || !TabMoveService.isAllOf(this.layout.available(), tabs)) {
      await this.moveAsync(tabs, setId, { point, window: null, isNewWindow: !isOverOther });
      return;
    }
    await this.bridge.dragTabsAsync(null);
    await this.bridge.moveWindowAsync(point.x - grab.x, point.y - grab.y);
  }

  private async moveByCommandAsync(commandArguments: JsonValue): Promise<JsonValue> {
    const tab = this.tabOf(commandArguments);
    const view = this.document.defaultView;
    if (Object.isNull(tab) || Object.isNull(view) || !this.canMoveByCommand(commandArguments))
      return null;
    const window = TabMoveService.windowOf(commandArguments);
    await this.moveAsync([tab], null, {
      point: new WindowPoint(view.screenX + Resources.tabWindowOffsetX, view.screenY + Resources.tabWindowOffsetY),
      window,
      isNewWindow: Object.isNull(window)
    });
    return null;
  }

  private canMoveByCommand(commandArguments: JsonValue): boolean {
    const tab = this.tabOf(commandArguments);
    return !Object.isNull(tab) && this.canCarry([tab]) && (!Object.isNull(TabMoveService.windowOf(commandArguments)) || !TabMoveService.isAllOf(this.layout.available(), [tab]));
  }

  private tabOf(commandArguments: JsonValue): Tab | null {
    const key = JsonReader.fromValue(commandArguments ?? {}).readOptionalString(Resources.tabArgument);
    return this.layout.available().groups.flatMap(t => t.tabs).find(t => t.key === key) ?? null;
  }

  private async moveAsync(tabs: readonly Tab[], setId: string | null, place: ITabMovePlace): Promise<void> {
    if (!this.canCarry(tabs))
      return;
    this.isMoving = true;
    try {
      await this.bridge.dragTabsAsync(null);
      const documents = tabs.filter(t => t instanceof DocumentTab);
      const losses = await this.findLossesAsync(documents);
      const isAskedOfDownloads = TabMoveService.isAllOf(this.layout.layout(), documents) && await this.bridge.hasActiveDownloadsAsync();
      if (await this.canLoseAsync(losses, isAskedOfDownloads) && this.areOpen(documents) && await this.handOverAsync(documents, losses, setId, place))
        await this.closeEmptyAsync(isAskedOfDownloads);
    }
    finally {
      this.isMoving = false;
    }
  }

  private async handOverAsync(tabs: readonly DocumentTab[], losses: ReadonlyMap<DocumentTab, readonly WebViewSleepAnswer[]>, setId: string | null, place: ITabMovePlace): Promise<boolean> {
    for (const tab of tabs)
      this.webViews.setLeaving(tab, true);
    try {
      if (!await this.saveAsync(tabs) || !this.areOpen(tabs))
        return false;
      const set = Object.isNull(setId) ? null : this.layout.tabSets().find(setId);
      if (!await this.bridge.moveTabsAsync(this.describe(tabs, losses, set, place)))
        return false;
      this.letGo(tabs);
      return true;
    }
    finally {
      for (const tab of tabs)
        this.webViews.setLeaving(tab, false);
    }
  }

  private async saveAsync(tabs: readonly DocumentTab[]): Promise<boolean> {
    for (const tab of tabs) {
      const listener = this.listeners().get(tab.name);
      if (Object.isUndefined(listener))
        return false;
      await listener(String(tab.instance));
    }
    return true;
  }

  private letGo(tabs: readonly DocumentTab[]): void {
    for (const tab of tabs)
      this.webViews.withdrawOf(tab);
    this.layout.closeTabs(tabs.filter(t => this.layout.layout().isOpen(t)));
    for (const tab of tabs) {
      this.instances.hush(tab.name, String(tab.instance));
      this.history.forget(tab);
    }
  }

  private async closeEmptyAsync(isAskedOfDownloads: boolean): Promise<void> {
    if (!this.isEmpty() || (!isAskedOfDownloads && await this.bridge.hasActiveDownloadsAsync()))
      return;
    await this.layout.saveAsync();
    if (this.isEmpty())
      await this.bridge.actOnWindowAsync(WindowAction.Close);
  }

  private isEmpty(): boolean {
    return TabMoveService.isAllOf(this.layout.layout(), []);
  }

  private describe(tabs: readonly DocumentTab[], losses: ReadonlyMap<DocumentTab, readonly WebViewSleepAnswer[]>, set: TabSet | null, place: ITabMovePlace): JsonObject {
    return {
      [Resources.xField]: place.point.x,
      [Resources.yField]: place.point.y,
      [Resources.windowArgument]: place.window,
      [Resources.isNewWindowField]: place.isNewWindow,
      [Resources.tabsField]: [...losses].map(([t, lost]) => ({
        [Resources.nameField]: t.name,
        [Resources.instanceField]: String(t.instance),
        [Resources.titleField]: this.labels.titleOf(t) ?? this.labels.of(t).title,
        [Resources.lossesField]: lost,
        ...this.labels.lookOf(t).toPicture()
      })),
      [Resources.layoutField]: this.layoutOf(tabs, set),
      [Resources.tabSetField]: Object.isNull(set) ? null : { [Resources.nameField]: set.name, [Resources.colorField]: set.color }
    };
  }

  private async findLossesAsync(tabs: readonly DocumentTab[]): Promise<ReadonlyMap<DocumentTab, readonly WebViewSleepAnswer[]>> {
    return new Map(await Promise.all(tabs.map(async t => [t, await this.webViews.findMoveLossesAsync(t)] as const)));
  }

  private async canLoseAsync(losses: ReadonlyMap<DocumentTab, readonly WebViewSleepAnswer[]>, hasDownloads: boolean): Promise<boolean> {
    const texts = [
      ...[...losses].filter(([, t]) => t.length > 0).map(([tab, t]) => Resources.formatMoveQuestion(this.labels.of(tab).title, t)),
      ...hasDownloads ? [Resources.moveDownloadQuestion] : []
    ];
    const title = losses.size > 1 ? Resources.moveQuestionManyTitle : Resources.moveQuestionTitle;
    return texts.length === 0 || await this.questions.confirmAsync(new Confirmation(title, texts.join(" "), Resources.moveQuestionConfirm), this.ending.signal);
  }

  private areOpen(tabs: readonly Tab[]): boolean {
    return tabs.every(t => this.layout.available().isOpen(t));
  }

  private layoutOf(tabs: readonly DocumentTab[], set: TabSet | null): JsonObject {
    const layout = tabs.reduce((from, t) => from.openDocument(t, false), Layout.createDefault(this.layout.registry()));
    const titles = Object.fromEntries(tabs.flatMap(t => {
      const title = this.labels.titleOf(t);
      return Object.isNull(title) ? [] : [[t.key, title]];
    }));
    const looks = Object.fromEntries(tabs.map(t => [t.key, this.labels.lookOf(t).toPicture()]));
    const sets = Object.isNull(set) ? {} : { [Resources.tabSetsField]: TabSets.empty.with(new TabSet(set.id, set.name, set.color, false, tabs.map(t => t.key))).toJson() };
    return { ...layout.toJson(), [Resources.titlesField]: titles, [Resources.looksField]: looks, ...sets };
  }

  private isFree(arrival: JsonReader): boolean {
    try {
      const tabs = arrival.readObjectArray(Resources.tabsField).map(t => TabMoveService.tabFrom(t));
      const layout = this.layout.layout();
      return this.layout.isReady() && tabs.length > 0 && tabs.every(t => this.layout.registry().hasDocument(t.name) && !layout.isOpen(t));
    }
    catch (error) {
      this.errors.handleError(error);
      return false;
    }
  }

  private arrive(arrival: JsonReader): boolean {
    try {
      const arriving = arrival.readObjectArray(Resources.tabsField).map((t): IArrivingTab => ({
        tab: TabMoveService.tabFrom(t),
        title: t.readString(Resources.titleField),
        look: DocumentLook.fromPicture(t)
      }));
      const [first] = arriving;
      const point = arrival.readNullableObject(Resources.pointField);
      const place = Object.isNull(point) ? null : WindowPoint.from(point);
      const set = arrival.readNullableObject(Resources.tabSetField);
      const name = set?.readString(Resources.nameField) ?? String.empty;
      const color = set?.readString(Resources.colorField);
      if (Object.isUndefined(first) || !this.isFree(arrival))
        return false;
      const target = this.drags.showArriving(first.tab, place, !Object.isNull(set));
      this.drags.showArriving(first.tab, null);
      this.takeIn(arriving, target);
      if (!Object.isNull(set))
        this.sets.create(arriving.map(t => t.tab), name, Object.values(TabSetColor).find(t => t === color) ?? null);
      this.layout.activate(first.tab);
      return true;
    }
    catch (error) {
      this.errors.handleError(error);
      return false;
    }
  }

  private takeIn(arriving: readonly IArrivingTab[], target: DropTarget | null): void {
    let previous: DocumentTab | null = null;
    for (const { tab, title, look } of arriving) {
      this.instances.reopen(tab.name, String(tab.instance));
      this.labels.setTitle(tab, title);
      this.labels.setLook(tab, look);
      this.layout.openDocument(tab, false, previous);
      if (Object.isNull(previous) && !Object.isNull(target))
        this.layout.place(tab, target);
      previous = tab;
    }
  }

  private static tabFrom(json: JsonReader): DocumentTab {
    return new DocumentTab(json.readString(Resources.nameField), json.readString(Resources.instanceField));
  }

  private static isAllOf(layout: Layout, tabs: readonly Tab[]): boolean {
    return layout.documentGroups.flatMap(t => t.tabs).every(t => tabs.some(u => u.equals(t)));
  }

  private static windowOf(commandArguments: JsonValue): string | null {
    return JsonReader.fromValue(commandArguments).readOptionalString(Resources.windowArgument) ?? null;
  }
}
