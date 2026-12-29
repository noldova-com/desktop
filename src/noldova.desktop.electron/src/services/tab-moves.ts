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

import type { IMainProcessWindow } from "../interfaces/i-main-process-window.js";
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
    if (Object.isNull(target))
      return false;
    this.send(target, Resources.tabsOverChannel, TabMoves.pointIn(target, x, y));
    return true;
  }

  public async moveAsync(source: OpenWindow | null, move: unknown): Promise<boolean> {
    if (Object.isNull(source))
      return false;
    this.drag(source, null);
    try {
      const reader = JsonReader.fromValue(move);
      const x = reader.readInteger(Resources.xField);
      const y = reader.readInteger(Resources.yField);
      const tabs = reader.readObjectArray(Resources.tabsField);
      const panes = tabs.map(t => new WebViewPane(QualifiedName.parse(t.readString(Resources.nameField)), t.readString(Resources.instanceField)));
      const arrival = { [Resources.tabsField]: tabs.map(t => t.toJson()), [Resources.tabSetField]: reader.readNullableObject(Resources.tabSetField)?.toJson() ?? null };
      const key = reader.readNullableString(Resources.windowField);
      if (!Object.isNull(key)) {
        const chosen = this.options.windows.all.find(t => t !== source && t.key === key && !t.window.isDestroyed());
        return !Object.isUndefined(chosen) && await this.moveToOpenAsync(source, chosen, panes, { ...arrival, [Resources.pointField]: null });
      }
      const target = reader.readBoolean(Resources.isNewWindowField) ? null : this.windowAt(source, x, y);
      return await (Object.isNull(target) ? this.moveToNewAsync(source, x, y, panes, reader.readObject(Resources.layoutField).toJson())
        : this.moveToOpenAsync(source, target, panes, { ...arrival, [Resources.pointField]: TabMoves.pointIn(target, x, y) }));
    }
    catch (error) {
      this.options.log(Resources.formatTabsNotMoved(String(error)));
      return false;
    }
  }

  public moveWindow(source: OpenWindow | null, x: unknown, y: unknown): boolean {
    if (Object.isNull(source) || source.window.isFullScreen() || !Number.isSafeInteger(x) || !Number.isSafeInteger(y))
      return false;
    if (source.window.isMaximized())
      source.window.unmaximize();
    source.window.setBounds({ x: Number(x), y: Number(y) });
    return true;
  }

  public answer(target: OpenWindow | null, id: unknown, isTaken: unknown): boolean {
    const waiting = this.waiting.get(String(id));
    if (Object.isUndefined(waiting) || waiting.target !== target)
      return false;
    waiting.answer(isTaken === true);
    return true;
  }

  public static placeAt(x: number, y: number, source: ScreenArea, workAreas: readonly ScreenArea[], primary: ScreenArea): WindowState {
    const area = workAreas.find(t => t.overlapArea(x, y, 1, 1) > 0) ?? primary;
    const width = Math.max(Resources.windowMinimumWidth, Math.min(source.width, area.width));
    const height = Math.max(Resources.windowMinimumHeight, Math.min(source.height, area.height));
    const left = Math.max(area.x, Math.min(x - Resources.tabWindowOffsetX, area.x + area.width - width));
    const top = Math.max(area.y, Math.min(y - Resources.tabWindowOffsetY, area.y + area.height - height));
    return new WindowState(left, top, width, height, false);
  }

  private async moveToNewAsync(source: OpenWindow, x: number, y: number, panes: readonly WebViewPane[], layout: JsonObject): Promise<boolean> {
    const key = WindowList.createKey();
    if (!await this.options.layout.seedAsync(key, layout))
      return false;
    if (await this.options.sessions.movePanesAsync(source.key, key, panes) && this.options.openAt(source, key, x, y))
      return true;
    await this.options.sessions.movePanesAsync(key, source.key, panes);
    await this.options.layout.forgetAsync(key);
    return false;
  }

  private async moveToOpenAsync(source: OpenWindow, target: OpenWindow, panes: readonly WebViewPane[], arrival: JsonObject): Promise<boolean> {
    if (await this.options.sessions.movePanesAsync(source.key, target.key, panes) && await this.handOverAsync(target, arrival)) {
      target.focus();
      return true;
    }
    await this.options.sessions.movePanesAsync(target.key, source.key, panes);
    return false;
  }

  private async handOverAsync(target: OpenWindow, arrival: JsonObject): Promise<boolean> {
    const id = randomUUID();
    const answered = Promise.withResolvers<boolean>();
    const timer = setTimeout(() => answered.resolve(false), Resources.tabMoveAnswerLimit);
    this.waiting.set(id, { target, answer: answered.resolve });
    this.send(target, Resources.tabsArrivedChannel, { ...arrival, [Resources.idField]: id });
    const isTaken = await answered.promise;
    clearTimeout(timer);
    this.waiting.delete(id);
    return isTaken;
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
