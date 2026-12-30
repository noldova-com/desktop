/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Socket } from "node:net";

import "@noldova/context.core";
import { ProcessIdentity, ProcessTree } from "@noldova/context.processes";

import type { ConnectedRuntime } from "../../models/connected-runtime.js";
import { Resources } from "../../resources.js";
import type { DataDirectory } from "../data-directory/data-directory.js";
import { DiscoveryReader } from "../discovery/discovery.reader.js";
import { OwnershipLock } from "../ownership/ownership-lock.js";
import type { ConnectedRuntimeReader } from "./connected-runtime.reader.js";

export class ConnectedRuntimeEnder {
  private readonly dataDirectory: DataDirectory;
  private readonly platform: string;
  private readonly reader: ConnectedRuntimeReader;
  private readonly log: (text: string) => void;
  private connected: Promise<ConnectedRuntime | null> | null = null;
  private unconfirmed: string = Resources.runtimeNotConfirmed;

  public constructor(dataDirectory: DataDirectory, platform: string, reader: ConnectedRuntimeReader, log: (text: string) => void) {
    this.dataDirectory = dataDirectory;
    this.platform = platform;
    this.reader = reader;
    this.log = log;
  }

  public remember(socket: Socket, token: string): void {
    this.unconfirmed = Resources.runtimeNotConfirmed;
    this.connected = this.reader.readAsync(socket, token).catch((error: unknown) => {
      this.unconfirmed = Resources.formatRuntimeNotIdentified(String(error));
      return null;
    });
  }

  public findAsync(): Promise<ConnectedRuntime | null> | null {
    return this.connected;
  }

  public async endFoundAsync(found: ConnectedRuntime | null, signal?: AbortSignal): Promise<boolean> {
    if (Object.isNull(found))
      return this.leave(this.unconfirmed);
    const identity = await ProcessIdentity.readAsync(found.process.processId);
    const doubt = await this.findDoubtAsync(found);
    if (!Object.isNull(doubt))
      return this.leave(doubt);
    if (Object.isUndefined(identity))
      return this.leave(Resources.runtimeGone);
    if (signal?.aborted === true || !OwnershipLock.isOwned(this.dataDirectory))
      return false;
    const ended = await ProcessTree.endAsync(identity);
    if (!ended.any())
      return this.leave(Resources.runtimeGone);
    this.log(Resources.formatHungRuntimeEnded(identity.processId));
    return true;
  }

  private leave(reason: string): boolean {
    if (OwnershipLock.isOwned(this.dataDirectory))
      this.log(Resources.formatRuntimeLeftRunning(reason));
    return false;
  }

  private async findDoubtAsync(found: ConnectedRuntime): Promise<string | null> {
    try {
      const discovery = await DiscoveryReader.readAsync(this.dataDirectory, this.platform);
      if (!Object.isNull(discovery) && discovery.token !== found.token || await this.reader.readOwnershipAsync() !== found.ownership)
        return Resources.runtimeReplaced;
      return await this.reader.isRunningAsync(found) ? null : Resources.runtimeGone;
    }
    catch (error) {
      return String(error);
    }
  }
}
