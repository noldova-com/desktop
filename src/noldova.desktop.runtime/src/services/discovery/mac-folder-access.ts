/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { userInfo } from "node:os";

import "@noldova/context.core";

import { AddonIncompleteException } from "../../exceptions/addon-incomplete.exception.js";
import type { IFolderAccess } from "../../interfaces/i-folder-access.js";
import type { IPosixProcessAddon } from "../../interfaces/i-posix-process-addon.js";
import { Resources } from "../../resources.js";
import type { SystemCommand } from "../commands/system-command.js";
import type { NativeAddon } from "../native/native-addon.js";

export class MacFolderAccess implements IFolderAccess {
  private readonly command: SystemCommand;
  private readonly addon: NativeAddon<IPosixProcessAddon>;
  private readonly user: string;

  public constructor(command: SystemCommand, addon: NativeAddon<IPosixProcessAddon>, user: string = userInfo().username) {
    this.command = command;
    this.addon = addon;
    this.user = user;
  }

  public async explainAsync(folder: string): Promise<string | null> {
    const ignored = this.explainVolume(folder);
    if (!Object.isNull(ignored))
      return ignored;
    const listing = await this.listAsync(folder);
    return this.isOwnersAlone(listing) ? null : listing.trim();
  }

  public explainVolume(folder: string): string | null {
    const addon = this.addon.load();
    if (Object.isUndefined(addon.readVolume))
      throw new AddonIncompleteException(this.addon.name);
    const [volume, isOwnershipIgnored] = this.addon.expect(addon.readVolume(folder), MacFolderAccess.isVolume);
    return isOwnershipIgnored ? Resources.formatOwnershipIgnored(volume) : null;
  }

  public listAsync(folder: string): Promise<string> {
    return this.command.runAsync(Resources.listCommand, [Resources.listAccessArgument, folder]);
  }

  public isOwnersAlone(listing: string): boolean {
    const owner = `${Resources.macUserQualifier}${this.user}`;
    const entries = listing.split(Resources.lineBreakPattern).slice(1).filter(t => t.trim().length > 0);
    if (!Resources.macFolderListingPattern.test(listing) || (entries.length === 0 && Resources.macAccessListModePattern.test(listing)))
      return false;
    return entries.every(t => {
      const entry = Resources.macAccessEntryPattern.exec(t);
      return !Object.isNull(entry) && (entry[2] === Resources.macDenyKind || entry[1] === owner);
    });
  }

  private static isVolume(value: unknown): value is readonly [string, boolean] {
    return Array.isArray(value) && value.length === 2 && Object.isString(value[0]) && Object.isBoolean(value[1]);
  }
}
