/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";

import "@noldova/context.core";
import { type JsonObject, JsonReader, type JsonValue } from "@noldova/context.json";
import { QualifiedName, WebViewPane } from "@noldova/desktop.protocol";

import type { ICarriedPane } from "../interfaces/i-carried-pane.js";
import type { ILeavingTabs } from "../interfaces/i-leaving-tabs.js";
import type { IMainProcessWindow } from "../interfaces/i-main-process-window.js";
import type { ITabMoveDecision } from "../interfaces/i-tab-move-decision.js";
import type { ITabMovesOptions } from "../interfaces/i-tab-moves-options.js";
import type { IWaitingTabs } from "../interfaces/i-waiting-tabs.js";
import type { ScreenArea } from "../models/screen-area.js";
import { WindowState } from "../models/window-state.js";
import { Resources } from "../resources.js";
import type { OpenWindow } from "./open-window.js";
import { WindowList } from "./window-list.js";

export class TabMoves {
  private readonly options: ITabMovesOptions;
  private readonly waiting: Map<string, IWaitingTabs> = new Map();
  private readonly pages: WeakMap<OpenWindow, number> = new WeakMap();
  private readonly decisions: WeakMap<OpenWindow, ITabMoveDecision> = new WeakMap();
  private hovered: OpenWindow | null = null;

  public constructor(options: ITabMovesOptions) {
    this.options = options;
  }

  public readWindows(source: OpenWindow | null): readonly JsonObject[] {
    return Object.isNull(source) ? [] : this.options.windows.all.filter(t => t !== source && !t.window.isDestroyed())
      .map(t => ({ [Resources.keyField]: t.key, [Resources.titleField]: t.window.getTitle() }));
  }

  public tellWindows(): void {
    for (const open of this.options.windows.all)
      this.send(open, Resources.otherWindowsChannel, this.readWindows(open));
  }

  public drag(source: OpenWindow | null, point: unknown): boolean {
    if (Object.isNull(source))
      return false;
    const at = Object.isNull(point) ? null : JsonReader.fromValue(point);
    const x = at?.readInteger(Resources.xField) ?? 0;
    const y = at?.readInteger(Resources.yField) ?? 0;
    const target = Object.isNull(at) ? null : this.windowAt(source, x, y);
    if (this.hovered !== target)
      this.send(this.hovered, Resources.tabsOverChannel, null);
    this.hovered = target;
    if (Object.isNull(target) || Object.isNull(at))
      return false;
    this.send(target, Resources.tabsOverChannel, { ...TabMoves.pointIn(target, x, y), [Resources.isSetField]: at.readBoolean(Resources.isSetField) });
    return true;
  }

  public async moveAsync(source: OpenWindow | null, move: unknown): Promise<boolean> {
    if (Object.isNull(source))
      return false;
    return await this.noteDecision(source, Object.isPlainObject(move) ? Reflect.get(move, Resources.idField) : null, this.moveNowAsync(source, move));
  }

  public decisionOf(window: OpenWindow | null, id: unknown): Promise<boolean> {
    const latest = Object.isNull(window) ? undefined : this.decisions.get(window);
    return Object.isUndefined(latest) || latest.id !== id ? Promise.resolve(false) : latest.isTaken;
  }

  public moveWindow(source: OpenWindow | null, x: unknown, y: unknown): boolean {
    if (Object.isNull(source) || source.window.isFullScreen() || !Number.isSafeInteger(x) || !Number.isSafeInteger(y))
      return false;
    if (source.window.isMaximized())
      source.window.unmaximize();
    source.window.setBounds({ x: Number(x), y: Number(y) });
    return true;
  }

  public async claimAsync(target: OpenWindow | null, id: unknown): Promise<boolean> {
    return await this.waitingFor(target, id)?.claimAsync() ?? false;
  }

  public async answerAsync(target: OpenWindow | null, id: unknown, layout: unknown): Promise<boolean> {
    const value = Object.isPlainObject(layout) ? JsonReader.fromValue(layout).toJson() : null;
    const waiting = this.waitingFor(target, id);
    if (Object.isNull(waiting))
      return false;
    const answering = waiting.answerAsync(value);
    return await (Object.isNull(value) ? answering : this.noteDecision(waiting.target, id, answering));
  }

  public endPage(window: OpenWindow): void {
    this.pages.set(window, this.pageOf(window) + 1);
    for (const waiting of [...this.waiting.values()].filter(t => t.target === window || !this.isSamePage(t.leaving.source, t.leaving.page)))
      waiting.end();
  }

  public static placeAt(x: number, y: number, source: ScreenArea, workAreas: readonly ScreenArea[], primary: ScreenArea): WindowState {
    const area = workAreas.find(t => t.overlapArea(x, y, 1, 1) > 0) ?? primary;
    const width = Math.max(Resources.windowMinimumWidth, Math.min(source.width, area.width));
    const height = Math.max(Resources.windowMinimumHeight, Math.min(source.height, area.height));
    const left = Math.max(area.x, Math.min(x - Resources.tabWindowOffsetX, area.x + area.width - width));
    const top = Math.max(area.y, Math.min(y - Resources.tabWindowOffsetY, area.y + area.height - height));
    return new WindowState(left, top, width, height, false);
  }

  private async moveNowAsync(source: OpenWindow, move: unknown): Promise<boolean> {
    this.drag(source, null);
    try {
      const reader = JsonReader.fromValue(move);
      const x = reader.readInteger(Resources.xField);
      const y = reader.readInteger(Resources.yField);
      const tabs = reader.readObjectArray(Resources.tabsField);
      const panes = tabs.map((t): ICarriedPane => ({
        pane: new WebViewPane(QualifiedName.parse(t.readString(Resources.nameField)), t.readString(Resources.instanceField)),
        accepted: new Set(t.readStringArray(Resources.lossesField))
      }));
      const leaving = this.leave(source, panes, reader.readObject(Resources.restField).toJson());
      const arrival = { [Resources.tabsField]: tabs.map(t => t.toJson()), [Resources.tabSetField]: reader.readNullableObject(Resources.tabSetField)?.toJson() ?? null };
      const key = reader.readNullableString(Resources.windowField);
      if (!Object.isNull(key)) {
        const chosen = this.options.windows.all.find(t => t !== source && t.key === key && !t.window.isDestroyed());
        return !Object.isUndefined(chosen) && await this.moveToOpenAsync(leaving, chosen, { ...arrival, [Resources.pointField]: null });
      }
      const target = reader.readBoolean(Resources.isNewWindowField) ? null : this.windowAt(source, x, y);
      return await (Object.isNull(target) ? this.moveToNewAsync(leaving, x, y, reader.readObject(Resources.layoutField).toJson())
        : this.moveToOpenAsync(leaving, target, { ...arrival, [Resources.pointField]: TabMoves.pointIn(target, x, y) }));
    }
    catch (error) {
      this.options.log(Resources.formatTabsNotMoved(String(error)));
      return false;
    }
  }

  private noteDecision(window: OpenWindow, id: unknown, decision: Promise<boolean>): Promise<boolean> {
    this.decisions.set(window, { id, isTaken: decision });
    return decision;
  }

  private leave(source: OpenWindow, panes: readonly ICarriedPane[], rest: JsonObject): ILeavingTabs {
    return { source, page: this.pageOf(source), clears: this.options.clears.mark, panes: panes.map(t => t.pane), views: this.options.hold(source, panes), rest };
  }

  private async moveToNewAsync(leaving: ILeavingTabs, x: number, y: number, layout: JsonObject): Promise<boolean> {
    const key = WindowList.createKey();
    let isCopied = false;
    let isTaken = false;
    try {
      isCopied = await this.copyAsync(leaving, key);
      isTaken = isCopied && this.isUnchanged(leaving) && await this.openAsync(leaving, key, x, y, layout);
      if (isTaken)
        await this.letGoAsync(leaving);
      return isTaken;
    }
    finally {
      if (isCopied && !isTaken) {
        this.options.close(key);
        await this.dropCopiesAsync(key, leaving.panes);
      }
    }
  }

  private async openAsync(leaving: ILeavingTabs, key: string, x: number, y: number, layout: JsonObject): Promise<boolean> {
    const opening = Promise.withResolvers<boolean>();
    const writing = this.writeAsync(leaving, key, layout, opening.promise);
    try {
      opening.resolve(this.options.openAt(leaving.source, key, x, y));
    }
    finally {
      opening.resolve(false);
    }
    return await writing;
  }

  private async moveToOpenAsync(leaving: ILeavingTabs, target: OpenWindow, arrival: JsonObject): Promise<boolean> {
    if (!await this.handOverAsync(leaving, target, arrival))
      return false;
    try {
      target.focus();
    }
    catch (error) {
      this.options.log(Resources.formatMovedTabsNotInFront(String(error)));
    }
    return true;
  }

  private async handOverAsync(leaving: ILeavingTabs, target: OpenWindow, arrival: JsonObject): Promise<boolean> {
    const id = randomUUID();
    const page = this.pageOf(target);
    const decided = Promise.withResolvers<boolean>();
    const copies: Promise<boolean>[] = [];
    let isCopied = false;
    let isWriting = false;
    const decide = (isTaken: boolean): void => {
      if (isWriting || !this.waiting.delete(id))
        return;
      clearTimeout(timer);
      decided.resolve(isTaken);
    };
    const startLimit = (): ReturnType<typeof setTimeout> => setTimeout(() => decide(false), Resources.tabMoveAnswerLimit);
    let timer = startLimit();
    this.waiting.set(id, {
      leaving,
      target,
      claimAsync: async () => {
        if (copies.length > 0)
          return false;
        clearTimeout(timer);
        const copying = this.copyAsync(leaving, target.key);
        copies.push(copying);
        isCopied = await copying;
        if (!isCopied)
          decide(false);
        if (!this.waiting.has(id))
          return false;
        timer = startLimit();
        return true;
      },
      answerAsync: async layout => {
        if (!isWriting && isCopied && !Object.isNull(layout) && this.isUnchanged(leaving)) {
          clearTimeout(timer);
          isWriting = true;
          const isTaken = await this.writeAsync(leaving, target.key, layout, Promise.resolve(true), () => this.isSamePage(target, page));
          isWriting = false;
          decide(isTaken);
        }
        else
          decide(false);
        return await decided.promise;
      },
      end: () => decide(false)
    });
    try {
      this.send(target, Resources.tabsArrivedChannel, { ...arrival, [Resources.idField]: id });
      const isTaken = await decided.promise;
      if (isTaken)
        await this.letGoAsync(leaving);
      return isTaken;
    }
    finally {
      decide(false);
      if (!await decided.promise && (await Promise.all(copies)).includes(true))
        await this.dropCopiesAsync(target.key, leaving.panes);
    }
  }

  private async writeAsync(leaving: ILeavingTabs, taker: string, layout: JsonObject, opening: Promise<boolean>, isTakerSame: () => boolean = () => true): Promise<boolean> {
    try {
      return await this.options.clears.holdAsync(() => this.options.layout.handOverAsync({
        giver: leaving.source.key,
        rest: leaving.rest,
        taker,
        layout,
        isReadyAsync: async () => await opening && await this.options.isListedAsync(taker),
        canStillMove: () => this.isUnchanged(leaving, isTakerSame()) && this.options.windows.all.some(t => t.key === taker && !t.window.isDestroyed())
      }));
    }
    catch (error) {
      this.options.log(Resources.formatTabsNotMoved(String(error)));
      return false;
    }
  }

  private pageOf(window: OpenWindow): number {
    return this.pages.get(window) ?? 0;
  }

  private isSamePage(open: OpenWindow, page: number): boolean {
    return open.window.isDestroyed() || this.pageOf(open) === page;
  }

  private isUnchanged(leaving: ILeavingTabs, isTakerSame: boolean = true): boolean {
    const isCleared = !this.options.clears.isUnchangedSince(leaving.clears);
    const isSame = isTakerSame && this.isSamePage(leaving.source, leaving.page) && (leaving.source.window.isDestroyed() || leaving.views.isUnchanged);
    if (isCleared || !isSame)
      this.options.log(isCleared ? Resources.tabsNotMovedForClear : Resources.tabsNotMovedForChange);
    return !isCleared && isSame;
  }

  private async copyAsync({ source, panes, views }: ILeavingTabs, to: string): Promise<boolean> {
    try {
      return await views.saveAsync() && !source.window.isDestroyed() && await this.options.sessions.copyPanesAsync(source.key, to, panes, views.filesWithPage);
    }
    catch (error) {
      this.options.log(Resources.formatTabsNotMoved(String(error)));
      return false;
    }
  }

  private async letGoAsync({ source, panes, views }: ILeavingTabs): Promise<void> {
    try {
      views.release();
    }
    catch (error) {
      this.options.log(Resources.formatMovedTabsNotReleased(String(error)));
    }
    await this.options.sessions.dropPanesAsync(source.key, panes);
  }

  private async dropCopiesAsync(window: string, panes: readonly WebViewPane[]): Promise<void> {
    if (!await this.options.sessions.dropCopiesAsync(window, panes))
      this.options.log(Resources.movedCopiesLeft);
  }

  private waitingFor(target: OpenWindow | null, id: unknown): IWaitingTabs | null {
    const waiting = this.waiting.get(String(id));
    return Object.isUndefined(waiting) || waiting.target !== target ? null : waiting;
  }

  private windowAt(source: OpenWindow, x: number, y: number): OpenWindow | null {
    const found = this.options.knowsPlaces() ? this.options.windows.all.findLast(({ window }) => TabMoves.covers(window, x, y)) ?? null : null;
    return found === source ? null : found;
  }

  private send(open: OpenWindow | null, channel: string, value: JsonValue): void {
    if (!Object.isNull(open) && !open.window.isDestroyed())
      open.window.webContents.send(channel, value);
  }

  private static covers(window: IMainProcessWindow, x: number, y: number): boolean {
    if (window.isDestroyed() || !window.isVisible() || window.isMinimized())
      return false;
    const area = window.getContentBounds();
    return x >= area.x && y >= area.y && x < area.x + area.width && y < area.y + area.height;
  }

  private static pointIn({ window }: OpenWindow, x: number, y: number): JsonObject {
    const area = window.getContentBounds();
    return { [Resources.xField]: x - area.x, [Resources.yField]: y - area.y };
  }
}
