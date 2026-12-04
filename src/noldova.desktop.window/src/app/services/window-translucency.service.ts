/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Injectable, type Signal, type WritableSignal, computed, inject, signal } from "@angular/core";

import type { Tab } from "../models/layout/tab.js";
import { Resources } from "../../resources.js";
import { PreloadBridgeService } from "./preload-bridge.service.js";

@Injectable({ providedIn: "root" })
export class WindowTranslucencyService {
  private readonly bridge: PreloadBridgeService = inject(PreloadBridgeService);
  private readonly requests: WritableSignal<ReadonlyMap<number, string>> = signal<ReadonlyMap<number, string>>(new Map<number, string>());
  private readonly modules: Signal<ReadonlySet<string>> = computed(() => this.bridge.canBeTranslucent ? new Set(this.requests().values()) : new Set<string>());
  private nextId: number = 1;

  public readonly isTranslucent: Signal<boolean> = computed(() => this.modules().size > 0);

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
