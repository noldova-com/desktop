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

import { DataDirectoryReplacedException } from "../../exceptions/data-directory-replaced.exception.js";
import { OwnershipRecord } from "../../models/ownership-record.js";
import { Resources } from "../../resources.js";
import type { ProcessPresence } from "../installation/process-presence.js";
import { ProcessExecutableReader } from "../process/process-executable.reader.js";
import type { HeldOwnershipRecord } from "./held-ownership-record.js";
import type { OwnershipLock } from "./ownership-lock.js";
import type { OwnershipPlace } from "./ownership-place.js";
import { OwnershipRecordFile } from "./ownership-record-file.js";

export class OwnershipRecorder {
  private static readonly kept: Set<OwnershipLock> = new Set<OwnershipLock>();

  private readonly lock: OwnershipLock;
  private readonly place: OwnershipPlace;
  private readonly user: number;
  private readonly executables: Pick<ProcessExecutableReader, "readAsync">;
  private readonly records: OwnershipRecordFile;
  private held: HeldOwnershipRecord | null = null;

  public constructor(lock: OwnershipLock, place: OwnershipPlace, platform: string, user: number = userInfo().uid,
    executables: Pick<ProcessExecutableReader, "readAsync"> = ProcessExecutableReader.create(platform)) {
    this.lock = lock;
    this.place = place;
    this.user = user;
    this.executables = executables;
    this.records = new OwnershipRecordFile(lock.dataDirectory.root, user);
  }

  public async recordAsync(presence: Pick<ProcessPresence, "stampAsync">, isPrivate: boolean): Promise<string | null> {
    await this.place.requireCurrentAsync();
    if (!isPrivate)
      return null;
    const reason = await this.takeAsync(presence).catch(t => DataDirectoryReplacedException.explainOther(t));
    await this.place.requireCurrentAsync();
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
    const held = await this.records.takeAsync();
    if (Object.isNull(held))
      return Resources.formatOwnershipPlaceTaken(this.records.file);
    try {
      await this.place.requireCurrentAsync(held);
    }
    catch (error) {
      await held.closeAsync();
      throw error;
    }
    this.held = held;
    await held.emptyAsync();
    const [stamp] = await presence.stampAsync([[process.pid, Resources.runtimeProcessRole]]);
    const program = await this.executables.readAsync(process.pid);
    const { folder, file } = this.place;
    if (Object.isUndefined(stamp) || Object.isNull(program) || Object.isNull(folder) || Object.isNull(file))
      return Resources.ownProcessNotRead;
    await held.writeAsync(new OwnershipRecord(stamp, this.user, program, folder, file, randomUUID()));
    return await held.isInPlaceAsync() ? null : Resources.formatOwnershipPlaceTaken(this.records.file);
  }
}
