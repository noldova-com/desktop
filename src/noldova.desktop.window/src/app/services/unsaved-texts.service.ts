/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DestroyRef, ErrorHandler, Injectable, inject } from "@angular/core";

import "@noldova/context.core";
import type { JsonObject } from "@noldova/context.json";
import type { KeptText } from "@noldova/desktop.protocol";

import { UnsavedText } from "../models/unsaved-text.js";
import { Resources } from "../../resources.js";
import { PreloadBridgeService } from "./preload-bridge.service.js";

@Injectable({ providedIn: "root" })
export class UnsavedTextsService {
  private readonly bridge: PreloadBridgeService = inject(PreloadBridgeService);
  private readonly errors: ErrorHandler = inject(ErrorHandler);
  private readonly texts: Set<UnsavedText> = new Set();
  private readonly forgetting: Set<Promise<void>> = new Set();
  private readonly listeners: Set<(moduleId: string) => void> = new Set();
  private handed: string = String.empty;
  private isRefused: boolean = false;
  private keeping: Promise<void> = Promise.resolve();
  private closes: number = 0;
  private registered: number = 0;
  private hasStarted: boolean = false;
  private timer: ReturnType<typeof setInterval> | undefined;

  public constructor() {
    this.timer = undefined;
    inject(DestroyRef).onDestroy(() => this.stopTimer());
  }

  public register(moduleId: string, read: (() => KeptText) | null): (isSaved: boolean) => void {
    const text = new UnsavedText(++this.registered, moduleId, read);
    this.texts.add(text);
    this.handed = String.empty;
    this.report();
    for (const listener of this.listeners)
      listener(moduleId);
    if (this.hasStarted)
      this.startTimer();
    return isSaved => {
      this.texts.delete(text);
      this.handed = String.empty;
      this.report();
      this.rest();
      if (isSaved)
        for (const key of text.keys)
          this.forget(moduleId, key);
    };
  }

  public onRegistered(listener: (moduleId: string) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public startKeeping(): () => void {
    this.handed = String.empty;
    this.closes++;
    this.hasStarted = true;
    this.startTimer();
    return () => {
      this.closes--;
      this.rest();
    };
  }

  public async keepLastAsync(): Promise<boolean> {
    this.handed = String.empty;
    let keeping: Promise<void> | null = null;
    let next = this.keepAsync(true);
    while (next !== keeping) {
      keeping = next;
      await Promise.all([keeping, ...this.forgetting]);
      next = this.keepAsync(false);
    }
    return [...this.texts].every(t => t.isKept);
  }

  public async settleAsync(): Promise<void> {
    if (this.texts.size === 0 && this.forgetting.size === 0)
      return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = new Promise<void>(resolve => {
      timer = setTimeout(() => resolve(), Resources.keepTextLimit);
    });
    await Promise.race([Promise.all([this.keepAsync(true), ...this.forgetting]), limit]);
    clearTimeout(timer);
  }

  public keepsAll(moduleId: string): boolean {
    const texts = [...this.texts].filter(t => t.moduleId === moduleId);
    return texts.length > 0 && texts.every(t => t.isKept);
  }

  public holds(moduleId: string): boolean {
    return [...this.texts].some(t => t.moduleId === moduleId);
  }

  private keepAsync(triesAgain: boolean): Promise<void> {
    const names = new Set<string>();
    const handing: UnsavedText[] = [];
    const payload: JsonObject[] = [];
    for (const text of this.texts) {
      const kept = this.read(text);
      if (Object.isNull(kept) || names.has(UnsavedTextsService.nameOf(text, kept))) {
        text.isKept = false;
        continue;
      }
      names.add(UnsavedTextsService.nameOf(text, kept));
      text.keys.add(kept.key);
      handing.push(text);
      payload.push({ [Resources.moduleField]: text.moduleId, [Resources.textField]: kept.toJson() });
    }
    const drafts = [...handing, ...[...this.texts].filter(t => !handing.includes(t))].map(t => t.draft);
    const handed = JSON.stringify([payload, drafts]);
    if (this.texts.size > 0 && (handed !== this.handed || (this.isRefused && triesAgain))) {
      this.handed = handed;
      this.isRefused = false;
      this.keeping = this.handOverAsync(handed, payload, handing, drafts);
    }
    return this.keeping;
  }

  private async handOverAsync(handed: string, payload: readonly JsonObject[], handing: readonly UnsavedText[], drafts: readonly string[]): Promise<void> {
    for (const text of handing)
      text.isKept = false;
    const isKept = await this.bridge.keepTextsAsync(payload, handing.length === this.texts.size, drafts).catch((error: unknown) => {
      this.errors.handleError(error);
      return false;
    });
    if (this.handed !== handed)
      return;
    for (const text of handing)
      text.isKept = isKept;
    this.isRefused = !isKept;
  }

  private read(text: UnsavedText): KeptText | null {
    try {
      const kept = text.read?.() ?? null;
      if (!Object.isNull(kept))
        text.note(kept);
      text.hasFailed = false;
      return kept;
    }
    catch (error) {
      if (!text.hasFailed)
        this.errors.handleError(error);
      text.hasFailed = true;
      return null;
    }
  }

  private rest(): void {
    if (this.closes === 0 && this.texts.size === 0)
      this.stopTimer();
  }

  private startTimer(): void {
    this.timer ??= setInterval(() => void this.keepAsync(this.closes > 0), Resources.keepTextInterval);
  }

  private stopTimer(): void {
    clearInterval(this.timer);
    this.timer = undefined;
  }

  private report(): void {
    this.bridge.setUnsavedTextAsync(this.texts.size > 0, [...this.texts].map(t => t.draft)).catch((error: unknown) => this.errors.handleError(error));
  }

  private forget(moduleId: string, key: string): void {
    const forgetting = this.bridge.forgetKeptTextAsync(moduleId, key).then(() => undefined, (error: unknown) => this.errors.handleError(error))
      .finally(() => this.forgetting.delete(forgetting));
    this.forgetting.add(forgetting);
  }

  private static nameOf(text: UnsavedText, kept: KeptText): string {
    return JSON.stringify([text.moduleId, kept.key]);
  }
}
