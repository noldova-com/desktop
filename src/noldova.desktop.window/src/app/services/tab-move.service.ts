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
import { TabSaveTimeoutException } from "../exceptions/tab-save-timeout.exception.js";
import type { IArrivingTab } from "../interfaces/i-arriving-tab.js";
import type { ITabCarrier } from "../interfaces/i-tab-carrier.js";
import type { ITabMovePlace } from "../interfaces/i-tab-move-place.js";
import { CommandContribution } from "../models/command-contribution.js";
import { Confirmation } from "../models/confirmation.js";
import { ListedConfirmation } from "../models/listed-confirmation.js";
import { DocumentLook } from "../models/document-look.js";
import { DocumentTab } from "../models/layout/document-tab.js";
import { Layout } from "../models/layout/layout.js";
import type { Tab } from "../models/layout/tab.js";
import type { TabDropTarget } from "../models/layout/tab-drop-target.js";
import { TabSet } from "../models/layout/tab-set.js";
import { TabSets } from "../models/layout/tab-sets.js";
import { WindowPoint } from "../models/window-point.js";
import { ConfirmationService } from "./confirmation.service.js";
import { DocumentHistoryService } from "./document-history.service.js";
import { DocumentInstancesService } from "./document-instances.service.js";
import { LayoutService } from "./layout.service.js";
import { LiveViewService } from "./live-view.service.js";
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
  private readonly views: LiveViewService = inject(LiveViewService);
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
  private isHandingOver: boolean = false;

  public readonly commands: readonly CommandContribution[] = [
    new CommandContribution(Resources.moveTabToWindowCommand, Resources.moveTabToWindowTitle, Resources.newWindowGlyph, null, t => this.moveByCommandAsync(t), t => this.canMoveByCommand(t), null,
      t => this.canMoveByCommand(t), true)
  ];

  public constructor() {
    this.drags.follow(this);
    const releases = [
      this.bridge.onTabsOver((point, isSet) => void this.drags.showArriving(new DocumentTab(Resources.arrivingTab, Resources.arrivingTab), point, isSet)),
      this.bridge.onTabsArrived(t => this.reserve(t), (t, answerAsync) => this.arriveAsync(t, answerAsync))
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
    return this.bridge.isManyWindows && !this.isMoving && tabs.length > 0 && tabs.every(t => !this.layout.frozen().has(t.key) && t instanceof DocumentTab && !Object.isUndefined(t.instance) && this.movable().has(t.name));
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
      const isAccepted = await this.canLoseAsync(losses, isAskedOfDownloads);
      if (!isAccepted || !this.areOpen(documents))
        return;
      const isMoved = await this.handOverAsync(documents, losses, setId, place);
      if (isMoved)
        await this.saveLeftAsync(isAskedOfDownloads);
    }
    finally {
      this.isMoving = false;
    }
  }

  private async handOverAsync(tabs: readonly DocumentTab[], losses: ReadonlyMap<DocumentTab, readonly WebViewSleepAnswer[]>, setId: string | null, place: ITabMovePlace): Promise<boolean> {
    this.isHandingOver = true;
    this.freeze(tabs);
    for (const tab of tabs)
      this.webViews.setLeaving(tab, true);
    try {
      const asked = await this.saveAsync(tabs);
      return !Object.isNull(asked) && await this.layout.holdSavesAsync(async () => {
        if (!this.areAsked(asked) || !this.areOpen(tabs) || tabs.some(t => this.layout.isCloseAsked(t)))
          return false;
        const move = this.describe(tabs, losses, Object.isNull(setId) ? null : this.layout.tabSets().find(setId), place);
        const id = crypto.randomUUID();
        const isTaken = await this.layout.decideAsync({ move: id, goneIfTaken: tabs },
          rest => this.bridge.moveTabsAsync({ ...move, [Resources.idField]: id, [Resources.restField]: rest }));
        if (isTaken)
          this.letGo(tabs);
        return isTaken;
      });
    }
    finally {
      this.isHandingOver = false;
      for (const tab of tabs)
        this.webViews.setLeaving(tab, false);
      this.layout.thaw(tabs, true);
    }
  }

  private async saveAsync(tabs: readonly DocumentTab[]): Promise<ReadonlyMap<string, (instance: string) => Promise<void>> | null> {
    const asked: Map<string, (instance: string) => Promise<void>> = new Map();
    for (const tab of tabs) {
      const listener = this.listeners().get(tab.name);
      if (Object.isUndefined(listener))
        return null;
      asked.set(tab.name, listener);
      await TabMoveService.saveInTimeAsync(tab, listener(String(tab.instance)));
      if (!this.areAsked(asked))
        return null;
    }
    return asked;
  }

  private areAsked(asked: ReadonlyMap<string, (instance: string) => Promise<void>>): boolean {
    return [...asked].every(([name, t]) => this.listeners().get(name) === t);
  }

  private freeze(tabs: readonly DocumentTab[]): void {
    this.layout.freeze(tabs);
    this.views.applyFrozen();
  }

  private letGo(tabs: readonly DocumentTab[]): void {
    this.layout.thaw(tabs, false);
    for (const tab of tabs)
      this.webViews.withdrawOf(tab);
    this.layout.closeTabs(tabs.filter(t => this.layout.layout().isOpen(t)));
    for (const tab of tabs) {
      this.instances.hush(tab.name, String(tab.instance));
      this.history.forget(tab);
    }
  }

  private async saveLeftAsync(isAskedOfDownloads: boolean): Promise<void> {
    await this.layout.saveAsync();
    if (!this.isEmpty() || (!isAskedOfDownloads && await this.bridge.hasActiveDownloadsAsync()))
      return;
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
    const losing = [...losses].filter(([, t]) => t.length > 0).map(([tab, t]) => ({ name: this.labels.of(tab).title, losses: t }));
    const title = losses.size > 1 ? Resources.moveQuestionManyTitle : Resources.moveQuestionTitle;
    if (losing.length > 1) {
      const rows = losing.map(t => ({ name: t.name, text: Resources.formatMoveLosses(t.losses) }));
      const note = hasDownloads ? Resources.moveDownloadQuestion : null;
      return await this.questions.confirmAsync(new ListedConfirmation(title, Resources.moveQuestionManyText, rows, note, Resources.moveQuestionConfirm), this.ending.signal);
    }
    const texts = [...losing.map(t => Resources.formatMoveQuestion(t.name, t.losses)), ...hasDownloads ? [Resources.moveDownloadQuestion] : []];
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

  private reserve(arrival: JsonReader): (() => void) | null {
    if (this.isHandingOver || !this.isFree(arrival))
      return null;
    const tabs = arrival.readObjectArray(Resources.tabsField).map(t => TabMoveService.tabFrom(t));
    if (tabs.some(t => this.layout.holdsOpen(t)))
      return null;
    const releases = [this.labels.awaitLabels(tabs), this.layout.holdOpens(tabs)];
    return () => {
      for (const release of releases)
        release();
    };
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

  private async arriveAsync(arrival: JsonReader, answerAsync: (layout: JsonObject | null) => Promise<boolean>): Promise<void> {
    const hasTabs = await this.layout.holdSavesAsync(() => this.takeAsync(arrival, this.read(arrival), answerAsync).catch((error: unknown) => {
      this.errors.handleError(error);
      return false;
    }));
    if (!hasTabs)
      await answerAsync(null);
  }

  private async takeAsync(arrival: JsonReader, arriving: readonly IArrivingTab[], answerAsync: (layout: JsonObject) => Promise<boolean>): Promise<boolean> {
    const tabs = arriving.map(t => t.tab);
    const [first] = tabs;
    if (Object.isUndefined(first))
      return false;
    const arrive = this.planArrival(arrival, first, tabs);
    const listTitles = (): ReadonlyMap<string, string> => new Map(arriving.filter(t => this.labels.awaitsTitle(t.tab)).map(t => [t.tab.key, t.title]));
    return await this.layout.decideAsync({ move: arrival.readString(Resources.idField), goneIfTaken: [], arrive, listTitles }, layout => this.answerAsync(arriving, answerAsync(layout)));
  }

  private async answerAsync(arriving: readonly IArrivingTab[], answer: Promise<boolean>): Promise<boolean> {
    const isTaken = await answer.catch((error: unknown) => {
      this.errors.handleError(error);
      return true;
    });
    if (isTaken)
      for (const { tab, title, look } of arriving) {
        this.labels.bring(tab, title, look);
        this.instances.reopen(tab.name, String(tab.instance));
      }
    return isTaken;
  }

  private read(arrival: JsonReader): readonly IArrivingTab[] {
    try {
      return !this.isFree(arrival) ? [] : arrival.readObjectArray(Resources.tabsField).map((t): IArrivingTab => ({
        tab: TabMoveService.tabFrom(t),
        title: t.readString(Resources.titleField),
        look: DocumentLook.fromPicture(t)
      }));
    }
    catch (error) {
      this.errors.handleError(error);
      return [];
    }
  }

  private planArrival(arrival: JsonReader, first: DocumentTab, tabs: readonly DocumentTab[]): () => void {
    const point = arrival.readNullableObject(Resources.pointField);
    const place = Object.isNull(point) ? null : WindowPoint.from(point);
    const set = arrival.readNullableObject(Resources.tabSetField);
    const name = set?.readString(Resources.nameField) ?? String.empty;
    const color = set?.readString(Resources.colorField);
    const target = this.drags.showArriving(first, place, !Object.isNull(set));
    this.drags.showArriving(first, null);
    const [from, before] = [this.layout.available(), this.layout.layout()];
    return () => {
      const now = this.layout.layout();
      const isInFront = now.hasSelectionOf(before) || Object.isNull(now.documents.active) && Object.isNull(now.maximizedSide);
      this.takeIn(tabs, target?.follow(from, this.layout.available(), this.layout.tabSets()) ?? null, isInFront);
      if (!Object.isNull(set))
        this.sets.create(tabs, name, Object.values(TabSetColor).find(t => t === color) ?? null);
      if (isInFront)
        this.layout.activate(first);
      else
        this.layout.keepSelection(now);
    };
  }

  private takeIn(tabs: readonly DocumentTab[], target: TabDropTarget | null, isInFront: boolean): void {
    let previous: DocumentTab | null = null;
    for (const tab of tabs) {
      this.layout.openDocument(tab, false, previous, isInFront);
      if (Object.isNull(previous) && !Object.isNull(target))
        this.layout.place(tab, target);
      previous = tab;
    }
  }

  private static async saveInTimeAsync(tab: DocumentTab, saving: Promise<void>): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new TabSaveTimeoutException(tab.name.slice(0, tab.name.indexOf(Resources.contributionSeparator)))), Resources.partSaveTimeout);
    });
    try {
      await Promise.race([saving, late]);
    }
    finally {
      clearTimeout(timer);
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
