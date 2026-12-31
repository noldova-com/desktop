/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { BigIntStats, Dirent } from "node:fs";
import { type FileHandle, lstat, open, readdir, writeFile } from "node:fs/promises";
import { userInfo } from "node:os";
import path from "node:path";

import "@noldova/context.core";

import type { OwnershipRecord } from "../../models/ownership-record.js";
import { SystemErrorCode } from "../../models/system-error-code.js";
import { Resources } from "../../resources.js";
import { FilePlace } from "../files/file-place.js";
import { FilePresence } from "../files/file-presence.js";
import { FolderCreation } from "../files/folder-creation.js";
import { HeldOwnershipRecord } from "./held-ownership-record.js";
import type { OwnershipPlace } from "./ownership-place.js";

export class OwnershipRecordFile {
  private readonly root: string;
  private readonly folder: string;
  private readonly user: number;
  private readonly platform: string;

  public readonly file: string;

  public constructor(root: string, user: number = userInfo().uid, platform: string = process.platform) {
    this.root = root;
    this.folder = path.join(root, Resources.ownershipFolderName);
    this.file = path.join(this.folder, Resources.ownershipRecordFileName);
    this.user = user;
    this.platform = platform;
  }

  public async takeAsync(): Promise<HeldOwnershipRecord | null> {
    const folder = await FilePresence.unlessMissingAsync(lstat(this.folder, { bigint: true }));
    if (!Object.isNull(folder) && !this.isOwnFolder(folder))
      return null;
    await FolderCreation.createAsync(this.folder, Resources.privateFolderMode);
    await this.createAsync();
    const held = await this.openAsync(Resources.existingWriteFlag);
    if (Object.isNull(held) || held.isRuntimes)
      return held;
    await held.closeAsync();
    return null;
  }

  public async emptyAsync(place: OwnershipPlace): Promise<void> {
    const held = await this.openAsync(Resources.existingWriteFlag);
    if (Object.isNull(held))
      return;
    try {
      if (!held.canName(place.folder))
        return;
      await place.requireCurrentAsync(held);
      await held.emptyAsync();
    }
    finally {
      await held.closeAsync();
    }
  }

  public async listUnrelatedAsync(): Promise<readonly string[]> {
    const name = await FilePlace.findSpellingAsync(this.root, Resources.ownershipFolderName);
    const folder = await FilePresence.unlessMissingAsync(lstat(this.folder, { bigint: true }));
    if (Object.isNull(folder))
      return [];
    if (!this.isOwnFolder(folder))
      return [name];
    const record = await FilePlace.findSpellingAsync(this.folder, Resources.ownershipRecordFileName);
    const unrelated: string[] = [];
    for (const entry of await readdir(this.folder, { withFileTypes: true })) {
      if (!await (entry.name === record ? this.isRecordAsync() : this.isProbeAsync(entry)))
        unrelated.push(Resources.formatRelativePath(name, entry.name));
    }
    return unrelated;
  }

  public async readAsync(): Promise<OwnershipRecord | null> {
    const record = (await this.readHeldAsync())?.record ?? null;
    return record?.user === this.user ? record : null;
  }

  public async readTextAsync(): Promise<string | null> {
    return (await this.readHeldAsync())?.text ?? null;
  }

  public async canNameAsync(folder: string): Promise<boolean> {
    return (await this.readHeldAsync())?.canName(folder) === true;
  }

  private async createAsync(): Promise<void> {
    try {
      await writeFile(this.file, String.empty, { flag: Resources.exclusiveWriteFlag, mode: Resources.privateFileMode });
    }
    catch (error) {
      SystemErrorCode.expect(error, Resources.existingFileErrorCode);
    }
  }

  private async isRecordAsync(): Promise<boolean> {
    const held = await this.readHeldAsync().catch(() => null);
    return held?.isRuntimes === true;
  }

  private async isProbeAsync(entry: Dirent): Promise<boolean> {
    return entry.isDirectory() && Resources.ownershipProbePattern.test(entry.name) && (await readdir(path.join(this.folder, entry.name))).length === 0;
  }

  private async readHeldAsync(): Promise<HeldOwnershipRecord | null> {
    const held = await this.openAsync(Resources.readFlag);
    await held?.closeAsync();
    return held;
  }

  private openAsync(flag: string): Promise<HeldOwnershipRecord | null> {
    return FilePresence.unlessMissingAsync(this.openOwnAsync(flag));
  }

  private async openOwnAsync(flag: string): Promise<HeldOwnershipRecord | null> {
    if (!this.isOwnFolder(await lstat(this.folder, { bigint: true })))
      return null;
    const file = await lstat(this.file, { bigint: true });
    if (!this.isOwnFile(file))
      return null;
    const handle = await open(this.file, flag);
    let held: HeldOwnershipRecord | null = null;
    try {
      held = await this.holdAsync(handle, FilePlace.of(file));
      return held;
    }
    finally {
      if (Object.isNull(held))
        await handle.close();
    }
  }

  private async holdAsync(handle: FileHandle, place: string): Promise<HeldOwnershipRecord | null> {
    const file = await handle.stat({ bigint: true });
    return this.isOwnFile(file) && FilePlace.of(file) === place ? new HeldOwnershipRecord(this.file, handle, await handle.readFile(Resources.utf8Encoding)) : null;
  }

  private isOwnFolder(stats: BigIntStats): boolean {
    return stats.isDirectory() && this.isOwn(stats, Resources.privateFolderMode);
  }

  private isOwnFile(stats: BigIntStats): boolean {
    return stats.isFile() && Number(stats.nlink) === 1 && Number(stats.size) <= Resources.ownershipRecordLimit && this.isOwn(stats, Resources.privateFileMode);
  }

  private isOwn(stats: BigIntStats, mode: number): boolean {
    return this.platform === Resources.windowsPlatform || (Number(stats.uid) === this.user && (Number(stats.mode) & Resources.allRightsMask) === mode);
  }
}
