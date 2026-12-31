/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";
import { chmod } from "node:fs/promises";
import { userInfo } from "node:os";

import "@noldova/context.core";

import { OwnershipRecord } from "../../models/ownership-record.js";
import { Resources } from "../../resources.js";
import { FilePlace } from "../files/file-place.js";
import type { ProcessPresence } from "../installation/process-presence.js";
import { ProcessExecutableReader } from "../process/process-executable.reader.js";
import type { OwnershipLock } from "./ownership-lock.js";
import { OwnershipRecordFile } from "./ownership-record-file.js";

export class OwnershipRecorder {
  private readonly lock: OwnershipLock;
  private readonly user: number;
  private readonly executables: Pick<ProcessExecutableReader, "readAsync">;
  private readonly records: OwnershipRecordFile;

  public constructor(lock: OwnershipLock, platform: string, user: number = userInfo().uid,
    executables: Pick<ProcessExecutableReader, "readAsync"> = ProcessExecutableReader.create(platform)) {
    this.lock = lock;
    this.user = user;
    this.executables = executables;
    this.records = new OwnershipRecordFile(lock.dataDirectory.root, user);
  }

  public async recordAsync(presence: Pick<ProcessPresence, "stampAsync">, isPrivate: boolean): Promise<string | null> {
    try {
      if (!await this.records.discardAsync())
        return Resources.formatOwnershipNotRecorded(Resources.ownershipPlaceTaken);
      if (isPrivate)
        await this.writeAsync(presence);
      return null;
    }
    catch (error) {
      await this.markAsync();
      return Resources.formatOwnershipNotRecorded(String(error));
    }
  }

  public async forgetAsync(): Promise<void> {
    try {
      await this.records.discardAsync();
    }
    catch {
      await this.markAsync();
    }
  }

  private async writeAsync(presence: Pick<ProcessPresence, "stampAsync">): Promise<void> {
    const { root, ownershipDatabase } = this.lock.dataDirectory;
    const [stamp] = await presence.stampAsync([[process.pid, Resources.runtimeProcessRole]]);
    const program = await this.executables.readAsync(process.pid);
    if (Object.isUndefined(stamp) || Object.isNull(program))
      return;
    const [folder, lock] = await Promise.all([FilePlace.readAsync(root), FilePlace.readAsync(ownershipDatabase)]);
    await this.records.writeAsync(new OwnershipRecord(stamp, this.user, program, folder, lock, randomUUID()));
  }

  private async markAsync(): Promise<void> {
    await chmod(this.lock.dataDirectory.root, Resources.unfinishedFolderMode);
  }
}
