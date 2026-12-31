/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Socket } from "node:net";

import "@noldova/context.core";

import type { IPeerIdApi } from "../../interfaces/i-peer-id-api.js";
import type { IRuntimePeerCheck } from "../../interfaces/i-runtime-peer-check.js";
import { ConnectedRuntime } from "../../models/connected-runtime.js";
import { SystemErrorCode } from "../../models/system-error-code.js";
import { Resources } from "../../resources.js";
import type { DataDirectory } from "../data-directory/data-directory.js";
import { FilePlace } from "../files/file-place.js";
import type { ProcessPresence } from "../installation/process-presence.js";
import { OwnershipRecordFile } from "../ownership/ownership-record-file.js";
import { PosixPeerProcessApi } from "../process/posix-peer-process-api.js";
import { WindowsPeerProcessApi } from "../process/windows-peer-process-api.js";
import { RuntimePeerCheck } from "../terminal-host/runtime-peer-check.js";

export class ConnectedRuntimeReader {
  private readonly dataDirectory: DataDirectory;
  private readonly ids: IPeerIdApi;
  private readonly check: IRuntimePeerCheck;
  private readonly records: OwnershipRecordFile;
  private readonly presence: Pick<ProcessPresence, "stampAsync">;

  public constructor(dataDirectory: DataDirectory, ids: IPeerIdApi, check: IRuntimePeerCheck, presence: Pick<ProcessPresence, "stampAsync">) {
    this.dataDirectory = dataDirectory;
    this.ids = ids;
    this.check = check;
    this.records = new OwnershipRecordFile(dataDirectory.root);
    this.presence = presence;
  }

  public static create(dataDirectory: DataDirectory, platform: string, program: string, presence: Pick<ProcessPresence, "stampAsync">): ConnectedRuntimeReader {
    const ids = platform === Resources.windowsPlatform ? WindowsPeerProcessApi.create() : PosixPeerProcessApi.create(platform);
    return new ConnectedRuntimeReader(dataDirectory, ids, RuntimePeerCheck.create(platform, program, {}), presence);
  }

  public async readAsync(socket: Socket, token: string): Promise<ConnectedRuntime | null> {
    this.check.accept(socket);
    const ownership = await this.readOwnershipAsync();
    const processId = this.ids.readProcessId(socket);
    if (Object.isNull(ownership) || Object.isNull(processId) || processId === process.pid || !await this.check.isRuntimeAsync(socket))
      return null;
    const [stamp] = await this.presence.stampAsync([[processId, Resources.runtimeProcessRole]]);
    const generation = await this.readGenerationAsync(processId);
    return Object.isUndefined(stamp) || socket.destroyed || this.ids.readProcessId(socket) !== processId ? null : new ConnectedRuntime(stamp, token, ownership, generation);
  }

  public async isRunningAsync(runtime: ConnectedRuntime): Promise<boolean> {
    const { processId, earliest, latest } = runtime.process;
    const [stamp] = await this.presence.stampAsync([[processId, Resources.runtimeProcessRole]]);
    return stamp?.earliest === earliest && stamp.latest === latest;
  }

  public async readGenerationAsync(processId: number): Promise<string | null> {
    const record = await this.records.readAsync().catch(() => null);
    return record?.process.processId === processId ? record.generation : null;
  }

  public async readOwnershipAsync(): Promise<string | null> {
    try {
      return await FilePlace.readAsync(this.dataDirectory.ownershipDatabase);
    }
    catch (error) {
      if (SystemErrorCode.isAny(error, Resources.missingPathCodes))
        return null;
      throw error;
    }
  }
}
