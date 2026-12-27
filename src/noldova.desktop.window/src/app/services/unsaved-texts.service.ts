/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ErrorHandler, Injectable, inject } from "@angular/core";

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
  private handed: string = String.empty;

  public register(moduleId: string, read: (() => KeptText) | null): (isSaved: boolean) => void {
    const text = new UnsavedText(moduleId, read);
    this.texts.add(text);
    this.handed = String.empty;
    this.report(true);
    return isSaved => {
      this.texts.delete(text);
      this.handed = String.empty;
      if (this.texts.size === 0)
        this.report(false);
      if (isSaved)
        for (const key of text.keys)
          this.forget(moduleId, key);
    };
  }

  public startKeeping(): () => void {
    this.handed = String.empty;
    const timer = setInterval(() => void this.keepAsync(), Resources.keepTextInterval);
    return () => clearInterval(timer);
  }

  public async settleAsync(): Promise<void> {
    if (this.texts.size === 0 && this.forgetting.size === 0)
      return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = new Promise<void>(resolve => {
      timer = setTimeout(() => resolve(), Resources.keepTextLimit);
    });
    await Promise.race([Promise.all([this.keepAsync(), ...this.forgetting]), limit]);
    clearTimeout(timer);
  }

  public keepsAll(moduleId: string): boolean {
    const texts = [...this.texts].filter(t => t.moduleId === moduleId);
    return texts.length > 0 && texts.every(t => t.isKept);
  }

  private async keepAsync(): Promise<void> {
    const handing: UnsavedText[] = [];
    const payload: JsonObject[] = [];
    for (const text of this.texts) {
      const kept = this.read(text);
      if (Object.isNull(kept))
        continue;
      text.keys.add(kept.key);
      handing.push(text);
      payload.push({ [Resources.moduleField]: text.moduleId, [Resources.textField]: kept.toJson() });
    }
    const handed = JSON.stringify(payload);
    if (handing.length === 0 || handed === this.handed)
      return;
    this.handed = handed;
    for (const text of handing)
      text.isKept = false;
    const isKept = await this.bridge.keepTextsAsync(payload, handing.length === this.texts.size).catch((error: unknown) => {
      this.errors.handleError(error);
      return false;
    });
    if (this.handed !== handed)
      return;
    for (const text of handing)
      text.isKept = isKept;
    if (!isKept)
      this.handed = String.empty;
  }

  private read(text: UnsavedText): KeptText | null {
    try {
      return text.read?.() ?? null;
    }
    catch (error) {
      this.errors.handleError(error);
      return null;
    }
  }

  private report(hasUnsavedText: boolean): void {
    this.bridge.setUnsavedTextAsync(hasUnsavedText).catch((error: unknown) => this.errors.handleError(error));
  }

  private forget(moduleId: string, key: string): void {
    const forgetting = this.bridge.forgetKeptTextAsync(moduleId, key).then(() => undefined, (error: unknown) => this.errors.handleError(error))
      .finally(() => this.forgetting.delete(forgetting));
    this.forgetting.add(forgetting);
  }
}
