/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Injectable, type WritableSignal, inject, signal } from "@angular/core";

import { SettingNote } from "../models/setting-note.js";
import type { SettingNoteAction } from "../models/setting-note-action.js";
import { SettingsService } from "./settings.service.js";

@Injectable({ providedIn: "root" })
export class SettingNoteService {
  private readonly settings: SettingsService = inject(SettingsService);
  private readonly notes: WritableSignal<ReadonlyMap<string, SettingNote>> = signal(new Map());

  public isSetting(setting: string): boolean {
    return this.settings.knownDefinitions().some(t => t.name.text === setting);
  }

  public set(setting: string, note: string | null, action: SettingNoteAction | null): void {
    this.notes.update(t => {
      const notes = new Map(t);
      notes.delete(setting);
      return Object.isNull(note) ? notes : notes.set(setting, new SettingNote(note, action));
    });
  }

  public read(setting: string): string | null {
    return this.notes().get(setting)?.text ?? null;
  }

  public readAction(setting: string): SettingNoteAction | null {
    return this.notes().get(setting)?.action ?? null;
  }
}
