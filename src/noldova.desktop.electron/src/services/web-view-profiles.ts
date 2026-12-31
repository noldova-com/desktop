/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";

import { WebViewProfile } from "../models/web-view-profile.js";
import { Resources } from "../resources.js";
import { FilePresence } from "./file-presence.js";
import type { ProtectedStorage } from "./protected-storage.js";

export class WebViewProfiles {
  private readonly locateProfiles: () => string;
  private readonly storage: ProtectedStorage;
  private readonly platform: string;
  private readonly log: (text: string) => void;
  private readonly chosen: Map<string, Promise<WebViewProfile>> = new Map();

  public constructor(locateProfiles: () => string, storage: ProtectedStorage, platform: string, log: (text: string) => void) {
    this.locateProfiles = locateProfiles;
    this.storage = storage;
    this.platform = platform;
    this.log = log;
  }

  public readAsync(module: string, profileKey: string): Promise<WebViewProfile> {
    const id = Resources.formatWebViewPartition(module, profileKey);
    const profile = this.chosen.get(id) ?? this.chooseAsync(id, module);
    this.chosen.set(id, profile);
    return profile;
  }

  public locate(module: string, profileKey: string): string {
    return this.folderOf(Resources.formatWebViewPartition(module, profileKey));
  }

  private folderOf(id: string): string {
    return join(this.locateProfiles(), id.slice(Resources.webViewPartitionPrefix.length));
  }

  private async chooseAsync(id: string, module: string): Promise<WebViewProfile> {
    const folder = this.folderOf(id);
    const isTemporary = this.platform !== Resources.windowsPlatform && await this.isLockedOutAsync(folder, module);
    if (isTemporary)
      this.log(Resources.formatWebViewProfileTemporary(module));
    return new WebViewProfile(id, folder, isTemporary);
  }

  private async isLockedOutAsync(folder: string, module: string): Promise<boolean> {
    const marks: string[] = [];
    for (const file of [join(folder, Resources.cookiesFile), join(folder, Resources.networkFolder, Resources.cookiesFile)])
      if (!await FilePresence.isMissingAsync(file))
        marks.push(...this.readMarks(file, module));
    if (marks.length === 0)
      return false;
    const key = await this.storage.readKeyMarkAsync();
    return Object.isNull(key) || marks.some(t => t !== String.empty && t !== key);
  }

  private readMarks(file: string, module: string): readonly string[] {
    try {
      const location = pathToFileURL(file);
      location.search = Resources.existingDatabaseSearch;
      const database = new DatabaseSync(location);
      try {
        const marks = database.prepare(Resources.cookieMarksQuery).all().map(t => String(t[Resources.markField]));
        return this.platform === Resources.linuxPlatform ? marks.filter(t => t !== Resources.fixedKeyMark) : marks;
      }
      finally {
        database.close();
      }
    }
    catch (error) {
      this.log(Resources.formatWebViewCookiesUnread(module, String(error)));
      return [String.empty];
    }
  }
}
