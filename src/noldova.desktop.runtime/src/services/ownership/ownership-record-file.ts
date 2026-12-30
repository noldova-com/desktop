/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";
import type { Stats } from "node:fs";
import { lstat, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";

import { OwnershipRecord } from "../../models/ownership-record.js";
import { Resources } from "../../resources.js";
import { FileFlush } from "../files/file-flush.js";
import { FilePresence } from "../files/file-presence.js";

export class OwnershipRecordFile {
  private readonly folder: string;
  private readonly file: string;
  private readonly user: number | undefined;

  public constructor(root: string, user: number | undefined = process.getuid?.()) {
    this.folder = path.join(root, Resources.ownershipFolderName);
    this.file = path.join(this.folder, Resources.ownershipRecordFileName);
    this.user = user;
  }

  public async discardAsync(): Promise<void> {
    await rm(this.folder, { recursive: true, force: true });
  }

  public async writeAsync(record: OwnershipRecord): Promise<void> {
    await mkdir(this.folder, { mode: Resources.privateFolderMode });
    const temporary = path.join(this.folder, Resources.formatTemporaryName(Resources.ownershipRecordFileName, randomUUID()));
    await writeFile(temporary, JSON.stringify(record.toJson()), { encoding: Resources.utf8Encoding, flag: Resources.exclusiveWriteFlag, mode: Resources.privateFileMode });
    await FileFlush.flushAsync(temporary);
    await rename(temporary, this.file);
    await FileFlush.flushFolderAsync(this.folder);
  }

  public async readAsync(): Promise<OwnershipRecord | null> {
    const text = await this.readTextAsync();
    const record = Object.isNull(text) ? null : OwnershipRecord.fromJson(JsonReader.parse(text).toJson());
    return record?.user === this.user ? record : null;
  }

  public async readTextAsync(): Promise<string | null> {
    const folder = await FilePresence.unlessMissingAsync(lstat(this.folder));
    const file = await FilePresence.unlessMissingAsync(lstat(this.file));
    const isUsable = this.isOwn(folder) && folder.isDirectory() && this.isOwn(file) && file.isFile() && file.nlink === 1 && file.size <= Resources.ownershipRecordLimit;
    return isUsable ? await FilePresence.unlessMissingAsync(readFile(this.file, Resources.utf8Encoding)) : null;
  }

  private isOwn(stats: Stats | null): stats is Stats {
    return !Object.isNull(stats) && stats.uid === this.user;
  }
}
