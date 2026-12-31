/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";
import { userInfo } from "node:os";

import "@noldova/context.core";

import { OwnershipRecord } from "../../models/ownership-record.js";
import { Resources } from "../../resources.js";
import { FilePlace } from "../files/file-place.js";
import { FilePresence } from "../files/file-presence.js";
import type { ProcessPresence } from "../installation/process-presence.js";
import { ProcessExecutableReader } from "../process/process-executable.reader.js";
import type { HeldOwnershipRecord } from "./held-ownership-record.js";
import type { OwnershipLock } from "./ownership-lock.js";
import { OwnershipRecordFile } from "./ownership-record-file.js";

export class OwnershipRecorder {
  private static readonly kept: Set<OwnershipLock> = new Set<OwnershipLock>();

  private readonly lock: OwnershipLock;
  private readonly user: number;
  private readonly executables: Pick<ProcessExecutableReader, "readAsync">;
  private readonly records: OwnershipRecordFile;
  private held: HeldOwnershipRecord | null = null;

  public constructor(lock: OwnershipLock, platform: string, user: number = userInfo().uid,
    executables: Pick<ProcessExecutableReader, "readAsync"> = ProcessExecutableReader.create(platform)) {
    this.lock = lock;
    this.user = user;
    this.executables = executables;
    this.records = new OwnershipRecordFile(lock.dataDirectory.root, user);
  }

  public async recordAsync(presence: Pick<ProcessPresence, "stampAsync">, isPrivate: boolean): Promise<string | null> {
    if (!isPrivate)
      return null;
    const reason = await this.takeAsync(presence).catch(String);
    return Object.isNull(reason) ? null : Resources.formatOwnershipNotRecorded(reason);
  }

  public async releaseAsync(): Promise<void> {
    try {
      await this.held?.emptyAsync();
      this.lock.release();
    }
    catch (error) {
      OwnershipRecorder.kept.add(this.lock);
      throw error;
    }
    finally {
      await this.held?.closeAsync();
    }
    this.held = null;
  }

  private async takeAsync(presence: Pick<ProcessPresence, "stampAsync">): Promise<string | null> {
    const { root, ownershipDatabase } = this.lock.dataDirectory;
    const folder = await FilePlace.readAsync(root);
    const lock = await FilePlace.readAsync(ownershipDatabase);
    const held = await this.records.takeAsync();
    if (Object.isNull(held))
      return Resources.formatOwnershipPlaceTaken(this.records.file);
    if (!await this.isSamePlaceAsync(folder, lock)) {
      await held.closeAsync();
      return Resources.folderReplaced;
    }
    this.held = held;
    await held.emptyAsync();
    const [stamp] = await presence.stampAsync([[process.pid, Resources.runtimeProcessRole]]);
    const program = await this.executables.readAsync(process.pid);
    if (Object.isUndefined(stamp) || Object.isNull(program))
      return null;
    await held.writeAsync(new OwnershipRecord(stamp, this.user, program, folder, lock, randomUUID()));
    if (!await this.isSamePlaceAsync(folder, lock))
      return Resources.folderReplaced;
    return await held.isInPlaceAsync() ? null : Resources.formatOwnershipPlaceTaken(this.records.file);
  }

  private async isSamePlaceAsync(folder: string, lock: string): Promise<boolean> {
    const { root, ownershipDatabase } = this.lock.dataDirectory;
    return await FilePresence.unlessMissingAsync(FilePlace.readAsync(root)) === folder && await FilePresence.unlessMissingAsync(FilePlace.readAsync(ownershipDatabase)) === lock;
  }
}
