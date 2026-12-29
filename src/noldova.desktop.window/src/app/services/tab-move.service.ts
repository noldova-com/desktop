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
import { WindowAction } from "@noldova/desktop.protocol";

import { Resources } from "../../resources.js";
import { TabSetColor } from "../enums/tab-set-color.js";
import type { ILeftPlace } from "../interfaces/i-left-place.js";
import type { ITabCarrier } from "../interfaces/i-tab-carrier.js";
import type { ITabMovePlace } from "../interfaces/i-tab-move-place.js";
import { CommandContribution } from "../models/command-contribution.js";
import { Confirmation } from "../models/confirmation.js";
import { DocumentLook } from "../models/document-look.js";
import { DocumentTab } from "../models/layout/document-tab.js";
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
      this.bridge.onTabsOver(t => void this.drags.showArriving(new DocumentTab(Resources.arrivingTab, Resources.arrivingTab), t)),
      this.bridge.onTabsArrived(t => this.arrive(t))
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

  public over(point: WindowPoint | null): void {
    this.bridge.dragTabsAsync(point).catch((error: unknown) => this.errors.handleError(error));
  }

  public drop(tabs: readonly Tab[], setId: string | null, point: WindowPoint, grab: WindowPoint): void {
    this.dropAsync(tabs, setId, point, grab).catch((error: unknown) => this.errors.handleError(error));
  }

  private async dropAsync(tabs: readonly Tab[], setId: string | null, point: WindowPoint, grab: WindowPoint): Promise<void> {
    const isOverOther = await this.bridge.dragTabsAsync(point);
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
      if (await this.canLoseAsync(tabs) && this.areOpen(tabs))
        await this.handOverAsync(tabs.filter(t => t instanceof DocumentTab), Object.isNull(setId) ? null : this.layout.tabSets().find(setId), place);
    }
    finally {
      this.isMoving = false;
    }
  }

  private async handOverAsync(tabs: readonly DocumentTab[], set: TabSet | null, place: ITabMovePlace): Promise<void> {
    const isEmptied = TabMoveService.isAllOf(this.layout.layout(), tabs);
    const move = this.describe(tabs, set, place);
    let isMoved = false;
    try {
      for (const tab of tabs) {
        this.webViews.setLeaving(tab, true);
        await this.listeners().get(tab.name)?.(String(tab.instance));
        this.webViews.withdrawOf(tab);
      }
      isMoved = this.areOpen(tabs) && await this.bridge.moveTabsAsync(move);
    }
    finally {
      await this.letGoAsync(tabs, isMoved);
    }
    if (!isMoved || !isEmptied)
      return;
    await this.layout.saveAsync();
    await this.bridge.actOnWindowAsync(WindowAction.Close);
  }

  private describe(tabs: readonly DocumentTab[], set: TabSet | null, place: ITabMovePlace): JsonObject {
    return {
      [Resources.xField]: place.point.x,
      [Resources.yField]: place.point.y,
      [Resources.windowArgument]: place.window,
      [Resources.isNewWindowField]: place.isNewWindow,
      [Resources.tabsField]: tabs.map(t => {
        const look = this.labels.lookOf(t);
        return {
          [Resources.nameField]: t.name,
          [Resources.instanceField]: String(t.instance),
          [Resources.titleField]: this.labels.titleOf(t) ?? this.labels.of(t).title,
          [Resources.imageField]: look.image,
          [Resources.imageGlyphField]: look.imageGlyph
        };
      }),
      [Resources.layoutField]: this.layoutOf(tabs, set),
      [Resources.tabSetField]: Object.isNull(set) ? null : { [Resources.nameField]: set.name, [Resources.colorField]: set.color }
    };
  }

  private async canLoseAsync(tabs: readonly Tab[]): Promise<boolean> {
    for (const tab of tabs) {
      const risk = await this.webViews.findMoveRiskAsync(tab);
      if (!Object.isNull(risk) && !await this.confirmAsync(Resources.formatMoveQuestion(this.labels.of(tab).title, risk)))
        return false;
    }
    return !TabMoveService.isAllOf(this.layout.layout(), tabs) || !await this.bridge.hasActiveDownloadsAsync() || await this.confirmAsync(Resources.moveDownloadQuestion);
  }

  private confirmAsync(text: string): Promise<boolean> {
    return this.questions.confirmAsync(new Confirmation(Resources.moveQuestionTitle, text, Resources.moveQuestionConfirm), this.ending.signal);
  }

  private async letGoAsync(tabs: readonly DocumentTab[], isMoved: boolean): Promise<void> {
    const places = tabs.flatMap(t => this.placeOf(t));
    this.layout.closeTabs(tabs);
    for (const tab of tabs) {
      this.instances.hush(tab.name, String(tab.instance));
      this.history.forget(tab);
      this.webViews.setLeaving(tab, false);
    }
    if (isMoved)
      return;
    await new Promise<void>(resolve => {
      setTimeout(resolve);
    });
    for (const place of places)
      this.takeBack(place);
  }

  private areOpen(tabs: readonly Tab[]): boolean {
    return tabs.every(t => this.layout.available().isOpen(t));
  }

  private placeOf(tab: DocumentTab): readonly ILeftPlace[] {
    const group = this.layout.layout().groupOf(tab);
    return Object.isNull(group) ? [] : [{ tab, groupId: group.id, index: group.tabs.findIndex(t => t.equals(tab)), set: this.layout.tabSets().of(tab) }];
  }

  private takeBack({ tab, groupId, index, set }: ILeftPlace): void {
    this.instances.reopen(tab.name, String(tab.instance));
    this.layout.openDocument(tab);
    if (!Object.isNull(this.layout.layout().group(groupId)))
      this.layout.moveTab(tab, groupId, index, true);
    this.layout.changeSets(t => Object.isNull(set) ? t.assign([tab], null) : Object.isNull(t.find(set.id)) ? t.with(set.withKeys([tab.key])) : t.assign([tab], set.id));
  }

  private layoutOf(tabs: readonly DocumentTab[], set: TabSet | null): JsonObject {
    const layout = tabs.reduce((from, t) => from.openDocument(t, false), Layout.createDefault(this.layout.registry()));
    const titles = Object.fromEntries(tabs.flatMap(t => {
      const title = this.labels.titleOf(t);
      return Object.isNull(title) ? [] : [[t.key, title]];
    }));
    const sets = Object.isNull(set) ? {} : { [Resources.tabSetsField]: TabSets.empty.with(new TabSet(set.id, set.name, set.color, false, tabs.map(t => t.key))).toJson() };
    return { ...layout.toJson(), [Resources.titlesField]: titles, ...sets };
  }

  private arrive(arrival: JsonReader): boolean {
    try {
      const tabs = arrival.readObjectArray(Resources.tabsField);
      const arriving = tabs.map(from => ({ tab: new DocumentTab(from.readString(Resources.nameField), from.readString(Resources.instanceField)), from }));
      const documents = arriving.map(t => t.tab);
      const first = documents[0];
      if (!this.layout.isReady() || Object.isUndefined(first) || !documents.every(t => this.layout.registry().hasDocument(t.name)))
        return false;
      const point = arrival.readNullableObject(Resources.pointField);
      const target = Object.isNull(point) ? null : this.drags.showArriving(first, WindowPoint.from(point));
      this.drags.showArriving(first, null);
      let previous: DocumentTab | null = null;
      for (const { tab, from } of arriving) {
        this.takeIn(tab, from, previous);
        if (Object.isNull(previous) && !Object.isNull(target))
          this.layout.place(tab, target);
        previous = tab;
      }
      const set = arrival.readNullableObject(Resources.tabSetField);
      if (!Object.isNull(set))
        this.sets.create(documents, set.readString(Resources.nameField), Object.values(TabSetColor).find(t => t === set.readString(Resources.colorField)) ?? null);
      this.layout.activate(first);
      return true;
    }
    catch (error) {
      this.errors.handleError(error);
      return false;
    }
  }

  private takeIn(tab: DocumentTab, from: JsonReader, previous: DocumentTab | null): void {
    this.instances.reopen(tab.name, String(tab.instance));
    this.labels.setTitle(tab, from.readString(Resources.titleField));
    this.labels.setLook(tab, DocumentLook.none.updated({
      image: from.readNullableString(Resources.imageField),
      imageGlyph: from.readNullableString(Resources.imageGlyphField)
    }));
    this.layout.openDocument(tab, false, previous);
  }

  private static isAllOf(layout: Layout, tabs: readonly Tab[]): boolean {
    return layout.documentGroups.flatMap(t => t.tabs).every(t => tabs.some(u => u.equals(t)));
  }

  private static windowOf(commandArguments: JsonValue): string | null {
    return JsonReader.fromValue(commandArguments).readOptionalString(Resources.windowArgument) ?? null;
  }
}
