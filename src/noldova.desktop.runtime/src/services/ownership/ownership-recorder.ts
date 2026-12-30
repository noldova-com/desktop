/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";
import { chmod } from "node:fs/promises";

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
  private readonly platform: string;
  private readonly user: number | undefined;
  private readonly executables: Pick<ProcessExecutableReader, "readAsync">;
  private readonly records: OwnershipRecordFile;

  public constructor(lock: OwnershipLock, platform: string, user: number | undefined = process.getuid?.(),
    executables: Pick<ProcessExecutableReader, "readAsync"> = ProcessExecutableReader.create(platform)) {
    this.lock = lock;
    this.platform = platform;
    this.user = user;
    this.executables = executables;
    this.records = new OwnershipRecordFile(lock.dataDirectory.root, user);
  }

  public async recordAsync(presence: Pick<ProcessPresence, "stampAsync">, isPrivate: boolean): Promise<string | null> {
    if (this.platform === Resources.windowsPlatform)
      return null;
    try {
      await this.records.discardAsync();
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
    if (this.platform === Resources.windowsPlatform)
      return;
    try {
      await this.records.discardAsync();
    }
    catch (error) {
      await this.markAsync();
      throw error;
    }
  }

  private async writeAsync(presence: Pick<ProcessPresence, "stampAsync">): Promise<void> {
    const { root, ownershipDatabase } = this.lock.dataDirectory;
    const [stamp] = await presence.stampAsync([[process.pid, Resources.runtimeProcessRole]]);
    const program = await this.executables.readAsync(process.pid);
    if (Object.isUndefined(this.user) || Object.isUndefined(stamp) || Object.isNull(program))
      return;
    const [folder, lock] = await Promise.all([FilePlace.readAsync(root), FilePlace.readAsync(ownershipDatabase)]);
    await this.records.writeAsync(new OwnershipRecord(stamp, this.user, program, folder, lock, randomUUID()));
  }

  private async markAsync(): Promise<void> {
    await chmod(this.lock.dataDirectory.root, Resources.unfinishedFolderMode);
  }
}
