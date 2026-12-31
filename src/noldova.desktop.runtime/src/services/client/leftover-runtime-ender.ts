/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { stat } from "node:fs/promises";

import "@noldova/context.core";
import { ProcessIdentity, ProcessTree } from "@noldova/context.processes";

import type { ILeftoverRuntimeParts } from "../../interfaces/i-leftover-runtime-parts.js";
import { LeftoverRuntime } from "../../models/leftover-runtime.js";
import type { OwnershipRecord } from "../../models/ownership-record.js";
import { Resources } from "../../resources.js";
import type { DataDirectory } from "../data-directory/data-directory.js";
import { PrivateFolder } from "../data-directory/private-folder.js";
import { DiscoveryReader } from "../discovery/discovery.reader.js";
import { FolderAccessFactory } from "../discovery/folder-access-factory.js";
import { FilePlace } from "../files/file-place.js";
import type { ProcessPresence } from "../installation/process-presence.js";
import { OwnershipLock } from "../ownership/ownership-lock.js";
import { OwnershipRecordFile } from "../ownership/ownership-record-file.js";
import { ProcessExecutableReader } from "../process/process-executable.reader.js";
import { ProcessHold } from "../process/process-hold.js";
import { ProcessOwnerReader } from "../process/process-owner.reader.js";

export class LeftoverRuntimeEnder {
  private readonly dataDirectory: DataDirectory;
  private readonly platform: string;
  private readonly program: string;
  private readonly log: (text: string) => void;
  private readonly parts: ILeftoverRuntimeParts;

  public constructor(dataDirectory: DataDirectory, platform: string, program: string, log: (text: string) => void, parts: ILeftoverRuntimeParts) {
    this.dataDirectory = dataDirectory;
    this.platform = platform;
    this.program = program;
    this.log = log;
    this.parts = parts;
  }

  public static create(dataDirectory: DataDirectory, platform: string, program: string, presence: Pick<ProcessPresence, "stampAsync">, log: (text: string) => void): LeftoverRuntimeEnder {
    return new LeftoverRuntimeEnder(dataDirectory, platform, program, log, {
      presence,
      executables: ProcessExecutableReader.create(platform),
      owners: ProcessOwnerReader.create(platform),
      folder: new PrivateFolder(dataDirectory.root, FolderAccessFactory.create(platform)),
      records: new OwnershipRecordFile(dataDirectory.root)
    });
  }

  public static isWhole(generation: string): boolean {
    return generation.split(Resources.lineSeparator).every(t => t !== String.empty);
  }

  public async readGenerationAsync(): Promise<string> {
    const lock = await FilePlace.readAsync(this.dataDirectory.ownershipDatabase).catch(() => String.empty);
    const holder = this.platform === Resources.windowsPlatform
      ? await FilePlace.readAsync(this.dataDirectory.discoveryFile).catch(() => null)
      : await this.parts.records.readTextAsync().catch(() => null);
    return [lock, holder ?? String.empty].join(Resources.lineSeparator);
  }

  public async endRecordedAsync(generation: string, signal?: AbortSignal): Promise<boolean> {
    if (this.platform === Resources.windowsPlatform)
      return this.leave(Resources.runtimeNotRecorded);
    try {
      const record = await this.readRecordAsync();
      if (!LeftoverRuntimeEnder.isWaitedFor(record, generation) || !await this.parts.folder.keepsMarkAsync())
        return this.leave(Resources.runtimeNotRecorded);
      const identity = await ProcessIdentity.readAsync(record.process.processId);
      const found = await this.describeAsync(record.process.processId);
      const isRecorded = !Object.isNull(found) && found.isSame(new LeftoverRuntime(record.process, record.program));
      if (Object.isUndefined(identity) || !isRecorded || !LeftoverRuntimeEnder.isWaitedFor(await this.readRecordAsync(), generation))
        return this.leave(Resources.runtimeNotRecorded);
      return signal?.aborted !== true && OwnershipLock.isOwned(this.dataDirectory) && await this.finishAsync(identity);
    }
    catch (error) {
      return this.leave(String(error));
    }
  }

  public async findAsync(): Promise<LeftoverRuntime | null> {
    try {
      const recorded = this.platform === Resources.windowsPlatform ? null : await this.readRecordAsync().catch(() => null);
      const processId = recorded?.process.processId ?? await this.readPublishedAsync();
      return Object.isNull(processId) ? null : await this.describeAsync(processId);
    }
    catch (error) {
      this.log(Resources.formatRuntimeNotIdentified(String(error)));
      return null;
    }
  }

  public async endAsync(leftover: LeftoverRuntime): Promise<boolean> {
    const hold = ProcessHold.open(this.platform, leftover.process.processId);
    if (Object.isNull(hold))
      return false;
    try {
      const identity = await ProcessIdentity.readAsync(leftover.process.processId);
      const current = await this.findAsync();
      return !Object.isUndefined(identity) && current?.isSame(leftover) === true && OwnershipLock.isOwned(this.dataDirectory) && await this.finishAsync(identity);
    }
    finally {
      hold[Symbol.dispose]();
    }
  }

  private static isWaitedFor(record: OwnershipRecord | null, generation: string): record is OwnershipRecord {
    return !Object.isNull(record) && [record.lock, JSON.stringify(record.toJson())].join(Resources.lineSeparator) === generation;
  }

  private async finishAsync(identity: ProcessIdentity): Promise<boolean> {
    if (!(await ProcessTree.endAsync(identity)).any())
      return false;
    this.log(Resources.formatHungRuntimeEnded(identity.processId));
    return true;
  }

  private leave(reason: string): boolean {
    if (OwnershipLock.isOwned(this.dataDirectory))
      this.log(Resources.formatRuntimeLeftRunning(reason));
    return false;
  }

  private async readRecordAsync(): Promise<OwnershipRecord | null> {
    const place = await this.parts.folder.readPrivatePlaceAsync();
    const record = await this.parts.records.readAsync();
    if (Object.isNull(record) || record.folder !== place)
      return null;
    const [folder, lock] = await Promise.all([FilePlace.readAsync(this.dataDirectory.root), FilePlace.readAsync(this.dataDirectory.ownershipDatabase)]);
    return folder === place && record.lock === lock ? record : null;
  }

  private async readPublishedAsync(): Promise<number | null> {
    const written = await stat(this.dataDirectory.discoveryFile).then(t => t.mtimeMs, () => null);
    const discovery = Object.isNull(written) ? null : await DiscoveryReader.readAsync(this.dataDirectory, this.platform);
    if (Object.isNull(written) || Object.isNull(discovery))
      return null;
    const identity = await ProcessIdentity.readAsync(discovery.processId);
    return Object.isUndefined(identity) || identity.startTime > written + Resources.hungRuntimeStartMargin ? null : discovery.processId;
  }

  private async describeAsync(processId: number): Promise<LeftoverRuntime | null> {
    if (processId === process.pid || !OwnershipLock.isOwned(this.dataDirectory))
      return null;
    const [stamp] = await this.parts.presence.stampAsync([[processId, Resources.runtimeProcessRole]]);
    const program = await this.parts.executables.readAsync(processId);
    if (Object.isUndefined(stamp) || Object.isNull(program) || !this.parts.executables.isSame(program, this.program) || !await this.parts.owners.isOwnAsync(processId))
      return null;
    return new LeftoverRuntime(stamp, program);
  }
}
