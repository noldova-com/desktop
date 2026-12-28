/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";
import type { BigIntStats } from "node:fs";
import { homedir } from "node:os";
import { basename, isAbsolute, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import "@noldova/context.core";

import type { JsonObject, JsonReader } from "@noldova/context.json";

import { LaunchFile } from "../services/launch-file.js";
import { Resources } from "../resources.js";

export class SavedPageLocation {
  private static readonly run = randomUUID();
  public readonly file: string;
  public readonly display: string;
  private folder: string | null;
  private restored: string | null;
  private identity: string | null = null;

  public constructor(url: string, folder: string | null = null, restored: string | null = null) {
    this.file = fileURLToPath(url);
    this.display = Resources.fileProtocol + Resources.webViewOriginSeparator + Resources.urlSeparator + encodeURIComponent(basename(this.file));
    this.folder = folder;
    this.restored = restored;
  }

  public acceptsFolder(folder: string): boolean {
    return (Object.isNull(this.folder) || this.folder === folder) && SavedPageLocation.isLocal(folder, process.platform);
  }

  public static isLocal(folder: string, platform: string): boolean {
    return platform === Resources.windowsPlatform ? Resources.windowsDrivePathPattern.test(folder) : folder.startsWith(Resources.urlSeparator);
  }

  public static acceptsOwner(owner: bigint, readUser: (() => number) | undefined): boolean {
    const user = readUser?.();
    return Object.isUndefined(user) || owner === 0n || owner === BigInt(user);
  }

  public static acceptsIdentity(previous: string | null, identity: string, platform: string, folder: string, home: string): boolean {
    if (Object.isNull(previous) || previous === identity || platform !== Resources.windowsPlatform)
      return true;
    const path = relative(home, folder);
    return !isAbsolute(path) && path !== ".." && !path.startsWith(".." + sep);
  }

  public accept(folder: string, info: BigIntStats, isPage: boolean): boolean {
    if (!this.acceptsFolder(folder) || !SavedPageLocation.acceptsOwner(info.uid, process.getuid))
      return false;
    if (!isPage)
      return this.folder === folder;
    const identity = SavedPageLocation.identityOf(info);
    const accepted = SavedPageLocation.acceptsIdentity(this.restored, identity, process.platform, folder, homedir());
    if (accepted) {
      this.folder = folder;
      this.identity = identity;
      this.restored = null;
    }
    return accepted;
  }

  public save(binding: string): JsonObject | null {
    const identity = this.identity ?? this.restored;
    if (Object.isNull(this.folder) || Object.isNull(identity))
      return null;
    return {
      [Resources.keyField]: binding, [Resources.pathField]: pathToFileURL(this.file).href,
      [Resources.folderField]: this.folder, [Resources.savedIdentityField]: identity,
      ...Object.isNull(this.identity) ? {} : { [Resources.savedPageRunField]: SavedPageLocation.run }
    };
  }

  public static pageOf(url: string): string {
    const index = url.indexOf("#");
    return index < 0 ? url : url.slice(0, index);
  }

  public static fragmentOf(url: string): string {
    return url.slice(SavedPageLocation.pageOf(url).length);
  }

  public static restore(reader: JsonReader, binding: string): SavedPageLocation | null {
    if (reader.readString(Resources.keyField) !== binding)
      return null;
    const url = reader.readString(Resources.pathField);
    const folder = reader.readString(Resources.folderField);
    if (LaunchFile.addressOf(url) !== url)
      return null;
    const location = new SavedPageLocation(url, folder, reader.readString(Resources.savedIdentityField));
    if (!location.acceptsFolder(folder))
      return null;
    if (reader.hasField(Resources.savedPageRunField) && reader.readString(Resources.savedPageRunField) === SavedPageLocation.run) {
      location.identity = location.restored;
      location.restored = null;
    }
    return location;
  }

  public static identityOf(info: BigIntStats): string {
    return `${info.ino}:${info.birthtimeNs}`;
  }
}
