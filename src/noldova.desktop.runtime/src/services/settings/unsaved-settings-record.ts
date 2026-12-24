/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFile, rm } from "node:fs/promises";
import type { Writable } from "node:stream";

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";

import { UnsavedSetting } from "../../models/unsaved-setting.js";
import { Resources } from "../../resources.js";
import { FilePresence } from "../files/file-presence.js";
import { HeldFileRetry } from "../files/held-file-retry.js";
import { OneStepFile } from "../files/one-step-file.js";
import type { SettingsService } from "./settings.service.js";
import type { UnsavedSettings } from "./unsaved-settings.js";

export class UnsavedSettingsRecord {
  private readonly file: string;
  private readonly settings: Pick<SettingsService, "define" | "read">;
  private readonly unsaved: UnsavedSettings;
  private readonly diagnostics: Writable;
  private telling: Promise<void> | null = null;

  public constructor(file: string, settings: Pick<SettingsService, "define" | "read">, unsaved: UnsavedSettings, diagnostics: Writable) {
    this.file = file;
    this.settings = settings;
    this.unsaved = unsaved;
    this.diagnostics = diagnostics;
  }

  public tellAsync(): Promise<void> {
    this.telling ??= this.tellLastAsync().catch((error: unknown) => {
      this.diagnostics.write(Resources.formatUnsavedSettingsNotTold(this.file, String(error)));
    });
    return this.telling;
  }

  public async saveAsync(): Promise<void> {
    await this.telling;
    try {
      const settings = this.unsaved.unread.map(t => UnsavedSetting.create(t, this.settings.read(t)).toJson());
      if (settings.length > 0)
        await OneStepFile.replaceAsync(this.file, JSON.stringify({ [Resources.settingsField]: settings }));
    }
    catch (error) {
      this.diagnostics.write(Resources.formatUnsavedSettingsNotKept(this.file, String(error)));
    }
  }

  private async tellLastAsync(): Promise<void> {
    const text = await FilePresence.unlessMissingAsync(readFile(this.file, Resources.utf8Encoding));
    if (Object.isNull(text))
      return;
    await HeldFileRetry.runAsync(() => rm(this.file));
    const settings = JsonReader.parse(text).readObjectArray(Resources.settingsField).map(t => UnsavedSetting.fromJson(t.toJson(), t.path));
    this.unsaved.tell(settings.filter(t => this.isBack(t)).map(t => t.key), t => this.settings.define(t));
  }

  private isBack(setting: UnsavedSetting): boolean {
    try {
      return setting.hasValue(this.settings.read(setting.key));
    }
    catch (error) {
      this.diagnostics.write(Resources.formatUnsavedSettingsNotTold(this.file, String(error)));
      return false;
    }
  }
}
