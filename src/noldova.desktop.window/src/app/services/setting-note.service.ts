/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Injectable, type WritableSignal, inject, signal } from "@angular/core";

import { SettingsService } from "./settings.service.js";

@Injectable({ providedIn: "root" })
export class SettingNoteService {
  private readonly settings: SettingsService = inject(SettingsService);
  private readonly notes: WritableSignal<ReadonlyMap<string, string>> = signal(new Map());

  public isSetting(setting: string): boolean {
    return this.settings.definitions().some(t => t.name.text === setting);
  }

  public set(setting: string, note: string | null): void {
    this.notes.update(t => new Map([...[...t].filter(u => u[0] !== setting), ...Object.isNull(note) ? [] : [[setting, note] as const]]));
  }

  public read(setting: string): string | null {
    return this.notes().get(setting) ?? null;
  }
}
