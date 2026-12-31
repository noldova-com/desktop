/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";
import type { Stats } from "node:fs";
import { lstat, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { userInfo } from "node:os";
import path from "node:path";

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";

import { OwnershipRecord } from "../../models/ownership-record.js";
import { Resources } from "../../resources.js";
import { FileFlush } from "../files/file-flush.js";
import { FilePresence } from "../files/file-presence.js";
import { FolderCreation } from "../files/folder-creation.js";
import { HeldFileRetry } from "../files/held-file-retry.js";

export class OwnershipRecordFile {
  private readonly folder: string;
  private readonly file: string;
  private readonly user: number;
  private readonly platform: string;

  public constructor(root: string, user: number = userInfo().uid, platform: string = process.platform) {
    this.folder = path.join(root, Resources.ownershipFolderName);
    this.file = path.join(this.folder, Resources.ownershipRecordFileName);
    this.user = user;
    this.platform = platform;
  }

  public async discardAsync(): Promise<boolean> {
    const folder = await FilePresence.unlessMissingAsync(lstat(this.folder));
    if (Object.isNull(folder))
      return true;
    if (!this.isOwnFolder(folder))
      return false;
    for (const entry of await readdir(this.folder, { withFileTypes: true })) {
      if (entry.isFile() && Resources.ownershipEntryPattern.test(entry.name) && await this.isDiscardedAsync(entry.name))
        await HeldFileRetry.runAsync(() => rm(path.join(this.folder, entry.name), { force: true }));
    }
    await FileFlush.flushFolderAsync(this.folder);
    return Object.isNull(await FilePresence.unlessMissingAsync(lstat(this.file)));
  }

  public async listUnrelatedAsync(): Promise<readonly string[]> {
    const folder = await FilePresence.unlessMissingAsync(lstat(this.folder));
    if (Object.isNull(folder))
      return [];
    if (!this.isOwnFolder(folder))
      return [Resources.ownershipFolderName];
    return (await readdir(this.folder)).filter(t => !Resources.ownershipEntryPattern.test(t)).map(t => Resources.formatRelativePath(Resources.ownershipFolderName, t));
  }

  public async writeAsync(record: OwnershipRecord): Promise<void> {
    await FolderCreation.createAsync(this.folder, Resources.privateFolderMode);
    const temporary = path.join(this.folder, Resources.formatTemporaryName(Resources.ownershipRecordFileName, randomUUID()));
    await writeFile(temporary, JSON.stringify(record.toJson()), { encoding: Resources.utf8Encoding, flag: Resources.exclusiveWriteFlag, mode: Resources.privateFileMode });
    await FileFlush.flushAsync(temporary);
    await rename(temporary, this.file);
    await FileFlush.flushFolderAsync(this.folder);
  }

  public async readAsync(): Promise<OwnershipRecord | null> {
    const text = await this.readTextAsync();
    const record = Object.isNull(text) ? null : OwnershipRecordFile.parse(text);
    return record?.user === this.user ? record : null;
  }

  public async readTextAsync(): Promise<string | null> {
    const folder = await FilePresence.unlessMissingAsync(lstat(this.folder));
    if (Object.isNull(folder) || !this.isOwnFolder(folder))
      return null;
    const file = await FilePresence.unlessMissingAsync(lstat(this.file));
    return !Object.isNull(file) && this.isOwnFile(file) && file.nlink === 1 ? await FilePresence.unlessMissingAsync(readFile(this.file, Resources.utf8Encoding)) : null;
  }

  private static parse(text: string): OwnershipRecord | null {
    try {
      return OwnershipRecord.fromJson(JsonReader.parse(text).toJson());
    }
    catch {
      return null;
    }
  }

  private async isDiscardedAsync(name: string): Promise<boolean> {
    if (name !== Resources.ownershipRecordFileName)
      return true;
    const file = await FilePresence.unlessMissingAsync(lstat(this.file));
    const text = !Object.isNull(file) && this.isOwnFile(file) ? await FilePresence.unlessMissingAsync(readFile(this.file, Resources.utf8Encoding)) : null;
    return !Object.isNull(text) && !Object.isNull(OwnershipRecordFile.parse(text));
  }

  private isOwnFolder(stats: Stats): boolean {
    return stats.isDirectory() && this.isOwn(stats, Resources.privateFolderMode);
  }

  private isOwnFile(stats: Stats): boolean {
    return stats.isFile() && stats.size <= Resources.ownershipRecordLimit && this.isOwn(stats, Resources.privateFileMode);
  }

  private isOwn(stats: Stats, mode: number): boolean {
    return this.platform === Resources.windowsPlatform || (stats.uid === this.user && (stats.mode & Resources.allRightsMask) === mode);
  }
}
