/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DestroyRef, Injectable, type Signal, type WritableSignal, computed, inject, signal } from "@angular/core";

import { AppearancePreferences } from "../models/appearance-preferences.js";
import type { Tab } from "../models/layout/tab.js";
import { Resources } from "../../resources.js";
import { PreloadBridgeService } from "./preload-bridge.service.js";
import { SettingsService } from "./settings.service.js";

@Injectable({ providedIn: "root" })
export class WindowTranslucencyService {
  private readonly bridge: PreloadBridgeService = inject(PreloadBridgeService);
  private readonly settings: SettingsService = inject(SettingsService);
  private readonly forcedColors: MediaQueryList = matchMedia(Resources.forcedColorsQuery);
  private readonly isForcedColors: WritableSignal<boolean> = signal(this.forcedColors.matches);
  private readonly forcedColorsChanged: () => void = () => this.isForcedColors.set(this.forcedColors.matches);
  private readonly stored: AppearancePreferences | null = AppearancePreferences.fromJson(this.bridge.initialAppearance);
  private readonly requests: WritableSignal<ReadonlyMap<number, string>> = signal<ReadonlyMap<number, string>>(new Map<number, string>());
  private readonly isClearable: Signal<boolean> = computed(() => this.bridge.canBeTranslucent && !this.isForcedColors());
  private readonly modules: Signal<ReadonlySet<string>> = computed(() => this.isClearable() ? new Set(this.requests().values()) : new Set<string>());
  private nextId: number = 1;

  public readonly opacity: Signal<number> = computed(() => {
    const value = this.settings.definitions().length === 0 ? this.stored?.windowOpacity : this.settings.values().get(Resources.windowOpacitySetting);
    return this.isClearable() && Object.isNumber(value) ? Math.min(Math.max(value, 0), Resources.opaqueWindowOpacity) : Resources.opaqueWindowOpacity;
  });
  public readonly isFaded: Signal<boolean> = computed(() => this.opacity() < Resources.opaqueWindowOpacity);
  public readonly isTranslucent: Signal<boolean> = computed(() => this.isFaded() || this.modules().size > 0);
  public readonly isBlurred: Signal<boolean> = computed(() =>
    !this.isFaded() || (this.settings.definitions().length === 0 ? this.stored?.hasWindowBlur : this.settings.values().get(Resources.windowBlurSetting)) !== false);

  public constructor() {
    this.forcedColors.addEventListener(Resources.changeEvent, this.forcedColorsChanged);
    inject(DestroyRef).onDestroy(() => this.forcedColors.removeEventListener(Resources.changeEvent, this.forcedColorsChanged));
  }

  public request(moduleId: string): () => void {
    const id = this.nextId++;
    this.requests.update(t => new Map(t).set(id, moduleId));
    return () => this.withdraw(id);
  }

  public isSeeThrough(tab: Tab | null): boolean {
    return !Object.isNull(tab) && this.modules().has(tab.name.slice(0, tab.name.indexOf(Resources.contributionSeparator)));
  }

  private withdraw(id: number): void {
    if (!this.requests().has(id))
      return;
    this.requests.update(t => {
      const kept = new Map(t);
      kept.delete(id);
      return kept;
    });
  }
}
