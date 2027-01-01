/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readdir, stat } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { ProcessIdentity } from "@noldova/context.processes";
import { BuildIdentity } from "@noldova/desktop.protocol";

import { TerminalHostPlaceState } from "../../enums/terminal-host-place-state.js";
import type { RuntimeDiscovery } from "../../models/runtime-discovery.js";
import { TerminalHostOptions } from "../../models/terminal-host-options.js";
import { TerminalHostPlace } from "../../models/terminal-host-place.js";
import { Resources } from "../../resources.js";
import { OwnEndpoint } from "../client/own-endpoint.js";
import type { DataDirectory } from "../data-directory/data-directory.js";
import { DiscoveryReader } from "../discovery/discovery.reader.js";
import { FilePresence } from "../files/file-presence.js";
import { FolderWatch } from "../files/folder-watch.js";
import { Installation } from "../installation/installation.js";
import { NameDigest } from "../installation/name-digest.js";
import { OwnershipLock } from "../ownership/ownership-lock.js";
import { ProcessExecutableReader } from "../process/process-executable.reader.js";
import { ProcessSignals } from "../process/process-signals.js";

export class TerminalHostPlaces {
  private readonly dataDirectory: DataDirectory;
  private readonly platform: string;
  private readonly identity: BuildIdentity;
  private readonly idleGrace: number;
  private readonly installation: string;
  private readonly log: (text: string) => void;

  public readonly first: TerminalHostOptions;
  public readonly moved: TerminalHostOptions;
  public readonly own: TerminalHostOptions;

  public constructor(dataDirectory: DataDirectory, program: string, platform: string, identity: BuildIdentity, idleGrace: number, log: (text: string) => void) {
    this.dataDirectory = dataDirectory;
    this.platform = platform;
    this.identity = identity;
    this.idleGrace = idleGrace;
    this.log = log;
    this.installation = Installation.locate(dataDirectory.root, program, platform);
    this.first = this.createOptions(null);
    const [moved, own] = TerminalHostPlaces.nameInstances(this.installation, identity);
    this.moved = this.createOptions(moved);
    this.own = this.createOptions(own);
  }

  public static async isRecordOfAsync(record: RuntimeDiscovery, options: TerminalHostOptions, platform: string): Promise<boolean> {
    const { instance, dataDirectory, socket } = options;
    if (!Object.isNull(instance) && !TerminalHostPlaces.nameInstances(Installation.locate(dataDirectory.root, record.executablePath, platform),
      new BuildIdentity(record.productVersion, record.protocolVersion, record.build)).includes(instance))
      return false;
    if (platform !== Resources.windowsPlatform)
      return await OwnEndpoint.isPlaceAsync(record.endpoint, socket);
    return OwnEndpoint.isPort(record.endpoint) && !Object.isNull(record.place) && await OwnEndpoint.isPlaceAsync(record.place, socket);
  }

  private static nameInstances(installation: string, identity: BuildIdentity): readonly [string, string] {
    const name = path.basename(installation);
    return [name, NameDigest.compute(JSON.stringify([name, identity.productVersion, identity.protocolVersion, identity.fingerprint]))];
  }

  public async readAsync(options: TerminalHostOptions): Promise<TerminalHostPlace> {
    const isLocked = OwnershipLock.isOwned(options.lockDirectory);
    if (!isLocked && options !== this.first)
      return new TerminalHostPlace(options, TerminalHostPlaceState.Free, null);
    const written = await stat(options.discoveryFile).then(t => t.mtimeMs, () => null);
    const record = await this.readRecordAsync(options);
    if (Object.isNull(record) || !ProcessSignals.isRunning(record.processId))
      return new TerminalHostPlace(options, isLocked ? TerminalHostPlaceState.Unknown : TerminalHostPlaceState.Free, null);
    if (this.isOwnBuild(record))
      return isLocked ? new TerminalHostPlace(options, TerminalHostPlaceState.Own, record) : new TerminalHostPlace(options, TerminalHostPlaceState.Free, null);
    return !isLocked && await this.isNumberReusedAsync(record, written)
      ? new TerminalHostPlace(options, TerminalHostPlaceState.Free, null)
      : new TerminalHostPlace(options, TerminalHostPlaceState.Other, record);
  }

  public async settleAsync(options: TerminalHostOptions, timeout: number = Resources.placeSettleTime): Promise<TerminalHostPlace> {
    const watch = FolderWatch.open(this.dataDirectory.discoveryFolder, this.log);
    try {
      const deadline = Date.now() + timeout;
      for (;;) {
        const isLastRead = Date.now() >= deadline;
        const place = await this.readAsync(options);
        if (place.state !== TerminalHostPlaceState.Unknown || isLastRead)
          return place;
        await watch.waitAsync(deadline - Date.now(), () => !OwnershipLock.isOwned(options.lockDirectory));
      }
    }
    finally {
      watch[Symbol.dispose]();
    }
  }

  public async listHeldAsync(): Promise<readonly TerminalHostPlace[]> {
    const names = await FilePresence.unlessMissingAsync(readdir(this.dataDirectory.terminalHostFolder)) ?? [];
    const others = names.filter(t => Resources.terminalInstancePattern.test(t)).map(t => this.createOptions(t));
    const places = await Promise.all([this.first, ...others].map(t => this.settleAsync(t)));
    return places.filter(t => t.state !== TerminalHostPlaceState.Free);
  }

  public isOfInstallation(place: TerminalHostPlace): boolean {
    return Object.isNull(place.record) || Installation.locate(this.dataDirectory.root, place.record.executablePath, this.platform) === this.installation;
  }

  private createOptions(instance: string | null): TerminalHostOptions {
    return new TerminalHostOptions(this.dataDirectory, this.idleGrace, undefined, instance);
  }

  private async isNumberReusedAsync(record: RuntimeDiscovery, written: number | null): Promise<boolean> {
    const identity = await ProcessIdentity.readAsync(record.processId).catch(() => undefined);
    if (Object.isNull(written) || Object.isUndefined(identity) || identity.startTime <= written + Resources.processStartMargin)
      return false;
    const executables = ProcessExecutableReader.create(this.platform);
    const program = await executables.readAsync(record.processId);
    return Object.isNull(program) || !executables.isSame(program, record.executablePath);
  }

  private readRecordAsync(options: TerminalHostOptions): Promise<RuntimeDiscovery | null> {
    return DiscoveryReader.readFileAsync(options.discoveryFile, this.platform).catch(() => null);
  }

  private isOwnBuild(record: RuntimeDiscovery): boolean {
    return record.productVersion === this.identity.productVersion && record.protocolVersion === this.identity.protocolVersion && record.build === this.identity.fingerprint;
  }
}
