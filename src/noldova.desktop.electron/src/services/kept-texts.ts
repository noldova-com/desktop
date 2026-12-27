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
  private texts: readonly KeptModuleText[] | null = null;
  private working: Promise<unknown> = Promise.resolve();

  public constructor(store: IDeviceFileStore, log: (text: string) => void, onKept: (open: OpenWindow) => void) {
    this.store = store;
    this.log = log;
    this.onKept = onKept;
  }

  public async keepAsync(open: OpenWindow | null, value: unknown, isComplete: unknown): Promise<boolean> {
    const texts = KeptTexts.listFrom(value);
    if (Object.isNull(open) || texts.length === 0 || !Object.isBoolean(isComplete))
      return false;
    const settle = open.coordinator.startKeeping();
    const isKept = await this.changeAsync(kept => [...kept.filter(t => !texts.some(u => u.isFor(t.moduleId, t.text.key))), ...texts]);
    if (isKept) {
      settle(texts, isComplete);
      this.onKept(open);
    }
    return isKept;
  }

  public async readAsync(open: OpenWindow | null, moduleId: unknown): Promise<readonly JsonObject[]> {
    if (Object.isNull(open))
      return [];
    const reading = this.working.then(() => this.loadAsync());
    this.working = reading.catch(() => undefined);
    try {
      return (await reading).filter(t => t.moduleId === moduleId).map(t => t.text.toJson());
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
    return await this.changeAsync(kept => kept.some(t => t.isFor(moduleId, key)) ? kept.filter(t => !t.isFor(moduleId, key)) : kept);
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
      return Object.isNull(json) ? [] : KeptTexts.listStrictly(json[Resources.textsField]);
    }
    catch (error) {
      if (!(error instanceof JsonException))
        throw error;
      this.log(Resources.keptTextsUnreadable);
      return [];
    }
  }

  private static listFrom(value: unknown): readonly KeptModuleText[] {
    try {
      return KeptTexts.listStrictly(value);
    }
    catch {
      return [];
    }
  }

  private static listStrictly(value: unknown): readonly KeptModuleText[] {
    if (!Array.isArray(value))
      return [];
    const listed: readonly unknown[] = value;
    return listed.map(t => KeptModuleText.fromJson(t));
  }
}
