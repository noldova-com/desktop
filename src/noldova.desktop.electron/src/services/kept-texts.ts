/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonException, type JsonObject } from "@noldova/context.json";

import type { IDeviceFileStore } from "../interfaces/i-device-file-store.js";
import { KeptModuleText } from "../models/kept-module-text.js";
import { Resources } from "../resources.js";
import type { OpenWindow } from "./open-window.js";

export class KeptTexts {
  private readonly store: IDeviceFileStore;
  private readonly log: (text: string) => void;
  private readonly onKept: (open: OpenWindow) => void;
  private readonly isOpen: (windowKey: string) => boolean;
  private readonly given: WeakMap<OpenWindow, Set<KeptModuleText>> = new WeakMap();
  private texts: readonly KeptModuleText[] | null = null;
  private working: Promise<unknown> = Promise.resolve();

  public constructor(store: IDeviceFileStore, log: (text: string) => void, onKept: (open: OpenWindow) => void, isOpen: (windowKey: string) => boolean) {
    this.store = store;
    this.log = log;
    this.onKept = onKept;
    this.isOpen = isOpen;
  }

  public async keepAsync(open: OpenWindow | null, value: unknown, isComplete: unknown, drafts?: unknown): Promise<boolean> {
    if (Object.isNull(open) || !Object.isBoolean(isComplete))
      return false;
    const texts = KeptTexts.listFrom(value, open.key);
    if (Object.isNull(texts) || texts.length === 0 && isComplete) {
      if (!Object.isUndefined(drafts))
        open.coordinator.startKeeping(drafts)([], false);
      return false;
    }
    const settle = open.coordinator.startKeeping(drafts);
    const isKept = texts.length === 0
      || await this.changeAsync(kept => [...kept.filter(t => t.windowKey !== open.key || !texts.some(u => u.isFor(t.moduleId, t.text.key))), ...texts]);
    settle(isKept ? texts : [], isKept && isComplete);
    this.onKept(open);
    return isKept;
  }

  public async readAsync(open: OpenWindow | null, moduleId: unknown): Promise<readonly JsonObject[]> {
    if (Object.isNull(open))
      return [];
    const reading = this.working.then(() => this.loadAsync());
    this.working = reading.catch(() => undefined);
    try {
      const found = (await reading).filter(t => t.moduleId === moduleId && this.isFree(t, open));
      this.given.set(open, new Set([...this.given.get(open) ?? [], ...found]));
      return found.map(t => t.text.toJson());
    }
    catch (error) {
      this.log(Resources.formatKeptTextsNotRead(String(error)));
      return [];
    }
  }

  public async forgetAsync(open: OpenWindow | null, moduleId: unknown, key: unknown): Promise<boolean> {
    if (Object.isNull(open) || !Object.isString(moduleId) || !Object.isString(key))
      return false;
    open.coordinator.forgetKept(moduleId, key);
    const isLeft = (kept: KeptModuleText): boolean => !kept.isFor(moduleId, key) || !this.isDone(kept, open);
    return await this.changeAsync(kept => kept.every(isLeft) ? kept : kept.filter(isLeft));
  }

  private isFree(kept: KeptModuleText, open: OpenWindow): boolean {
    return kept.windowKey === open.key || !this.isOpen(kept.windowKey);
  }

  private isDone(kept: KeptModuleText, open: OpenWindow): boolean {
    return kept.windowKey === open.key || (this.isFree(kept, open) && (this.given.get(open)?.has(kept) ?? false));
  }

  private changeAsync(change: (kept: readonly KeptModuleText[]) => readonly KeptModuleText[]): Promise<boolean> {
    const work = this.working.then(() => this.changeNowAsync(change)).catch((error: unknown) => {
      this.log(Resources.formatTextsNotKept(String(error)));
      return false;
    });
    this.working = work;
    return work;
  }

  private async changeNowAsync(change: (kept: readonly KeptModuleText[]) => readonly KeptModuleText[]): Promise<boolean> {
    const kept = await this.loadAsync();
    const texts = change(kept);
    if (texts === kept)
      return true;
    if (texts.length > Resources.keptTextCountLimit) {
      this.log(Resources.tooManyKeptTexts);
      return false;
    }
    await (texts.length === 0 ? this.store.deleteAsync() : this.store.writeAsync({ [Resources.textsField]: texts.map(t => t.toJson()) }, true));
    this.texts = texts;
    return true;
  }

  private async loadAsync(): Promise<readonly KeptModuleText[]> {
    this.texts ??= await this.readNowAsync();
    return this.texts;
  }

  private async readNowAsync(): Promise<readonly KeptModuleText[]> {
    try {
      const json = await this.store.readAsync();
      return Object.isNull(json) ? [] : KeptTexts.listStrictly(json[Resources.textsField], t => KeptModuleText.fromJson(t));
    }
    catch (error) {
      if (!(error instanceof JsonException))
        throw error;
      this.log(Resources.keptTextsUnreadable);
      return [];
    }
  }

  private static listFrom(value: unknown, windowKey: string): readonly KeptModuleText[] | null {
    try {
      return Array.isArray(value) ? KeptTexts.listStrictly(value, t => KeptModuleText.fromPage(t, windowKey)) : null;
    }
    catch {
      return null;
    }
  }

  private static listStrictly(value: unknown, read: (value: unknown) => KeptModuleText): readonly KeptModuleText[] {
    if (!Array.isArray(value))
      return [];
    const listed: readonly unknown[] = value;
    return listed.map(read);
  }
}
