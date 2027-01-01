/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";

import "@noldova/context.core";
import { type BuildIdentity, FailureCode } from "@noldova/desktop.protocol";

import { TerminalHostPlaceState } from "../../enums/terminal-host-place-state.js";
import { ConnectionRefusedException } from "../../exceptions/connection-refused.exception.js";
import { TerminalHostUnreachedException } from "../../exceptions/terminal-host-unreached.exception.js";
import type { IProcessStarter } from "../../interfaces/i-process-starter.js";
import type { IRuntimeClientListener } from "../../interfaces/i-runtime-client-listener.js";
import type { ITerminalHostConnector } from "../../interfaces/i-terminal-host-connector.js";
import { AppImageSource } from "../../models/app-image-source.js";
import type { ClientSettings } from "../../models/client-settings.js";
import type { RuntimeDiscovery } from "../../models/runtime-discovery.js";
import { TerminalHostOptions } from "../../models/terminal-host-options.js";
import type { TerminalHostPlace } from "../../models/terminal-host-place.js";
import { Resources } from "../../resources.js";
import { OwnEndpoint } from "../client/own-endpoint.js";
import { RuntimeClient } from "../client/runtime-client.js";
import type { DataDirectory } from "../data-directory/data-directory.js";
import { KeyFolder } from "../discovery/key-folder.js";
import { FolderWatch } from "../files/folder-watch.js";
import { TerminalHostEntry } from "./terminal-host-entry.js";
import { TerminalHostNames } from "./terminal-host-names.js";
import { TerminalHostNotices } from "./terminal-host-notices.js";
import { TerminalHostPlaces } from "./terminal-host-places.js";

export class TerminalHostConnector implements ITerminalHostConnector {
  public readonly notices: TerminalHostNotices;

  private readonly clientName: string = Resources.formatTerminalHostClient(randomUUID());
  private readonly places: TerminalHostPlaces;
  private connected: { readonly client: RuntimeClient; readonly record: RuntimeDiscovery; readonly options: TerminalHostOptions } | null = null;
  private readonly dataDirectory: DataDirectory;
  private readonly platform: string;
  private readonly environment: NodeJS.ProcessEnv;
  private readonly starter: IProcessStarter;
  private readonly identity: BuildIdentity;
  private readonly settings: ClientSettings;
  private readonly log: (text: string) => void;
  private readonly program: string;
  private readonly executable: string;
  private readonly entryPath: string;
  private readonly launchTimeoutMilliseconds: number;

  public constructor(dataDirectory: DataDirectory, platform: string, environment: NodeJS.ProcessEnv, starter: IProcessStarter, identity: BuildIdentity,
    settings: ClientSettings, log: (text: string) => void, executable: string = process.execPath, entryPath: string = TerminalHostEntry.entryPath,
    idleGraceMilliseconds: number = Resources.idleGrace, launchTimeoutMilliseconds: number = Resources.launchTimeout) {
    this.dataDirectory = dataDirectory;
    this.platform = platform;
    this.environment = environment;
    this.starter = starter;
    this.identity = identity;
    this.settings = settings;
    this.log = log;
    this.executable = executable;
    this.entryPath = entryPath;
    this.program = AppImageSource.locateProgram(environment, executable);
    this.places = new TerminalHostPlaces(dataDirectory, this.program, platform, identity, idleGraceMilliseconds, log);
    this.notices = new TerminalHostNotices(this.places, log);
    this.launchTimeoutMilliseconds = launchTimeoutMilliseconds;
  }

  public connectAsync(listener: IRuntimeClientListener): Promise<RuntimeClient> {
    return this.tryAsync(true, async () => {
      const found = await this.locateAsync(listener, this.launchTimeoutMilliseconds);
      return found instanceof TerminalHostOptions ? this.startAsync(listener, await this.choosePlaceAsync(found)) : found;
    });
  }

  public findAsync(listener: IRuntimeClientListener): Promise<RuntimeClient | null> {
    return this.tryAsync(false, async () => {
      const found = await this.locateAsync(listener);
      return found instanceof TerminalHostOptions ? null : found;
    });
  }

  public async readProcessIdAsync(): Promise<number | null> {
    if (!Object.isNull(this.connected) && this.connected.client.isConnected)
      return this.connected.record.processId;
    for (const options of [this.places.own, this.places.moved, this.places.first]) {
      const { state, record } = await this.places.readAsync(options);
      if (state === TerminalHostPlaceState.Own && record?.executablePath === this.program)
        return record.processId;
    }
    return null;
  }

  public async hasOtherHostsAsync(): Promise<boolean> {
    const used = !Object.isNull(this.connected) && this.connected.client.isConnected ? this.connected.options.discoveryFile : null;
    return (await this.places.listHeldAsync()).some(t => t.options.discoveryFile !== used);
  }

  private async tryAsync<T>(isStart: boolean, open: () => Promise<T>): Promise<T> {
    this.notices.begin();
    let opened: T;
    try {
      await KeyFolder.requirePrivateAsync(this.dataDirectory, isStart, this.platform, this.dataDirectory.terminalHostFolder);
      opened = await open();
    }
    catch (error) {
      this.notices.fail(error, isStart);
      throw error;
    }
    this.notices.succeed(!Object.isNull(opened));
    await this.notices.tellHeldAsync(Object.isNull(opened) ? null : this.connected);
    return opened;
  }

  private async locateAsync(listener: IRuntimeClientListener, timeout?: number): Promise<RuntimeClient | TerminalHostOptions> {
    const own = await this.places.settleAsync(this.places.own, timeout);
    if (own.state === TerminalHostPlaceState.Unknown || own.state === TerminalHostPlaceState.Other)
      throw new TerminalHostUnreachedException();
    const client = await this.reachAsync(own, listener) ?? await this.reachAsync(await this.places.readAsync(this.places.moved), listener);
    if (!Object.isNull(client))
      return client;
    const first = await this.places.settleAsync(this.places.first);
    if (first.state === TerminalHostPlaceState.Free)
      return first.options;
    try {
      return await this.reachAsync(first, listener) ?? (first.state === TerminalHostPlaceState.Own ? first : own).options;
    }
    catch (error) {
      if (!this.isOfMovedApp(error, first))
        throw error;
      return own.options;
    }
  }

  private async choosePlaceAsync(options: TerminalHostOptions): Promise<TerminalHostOptions> {
    return options === this.places.first && await TerminalHostNames.holdsForeignRecordAsync(options) ? this.places.own : options;
  }

  private isOfMovedApp(error: unknown, place: TerminalHostPlace): boolean {
    return error instanceof ConnectionRefusedException && error.failure?.code === FailureCode.Unauthorized && error.message === Resources.runtimeRefused
      && place.record?.executablePath !== this.program;
  }

  private async reachAsync(place: TerminalHostPlace, listener: IRuntimeClientListener): Promise<RuntimeClient | null> {
    if (place.state !== TerminalHostPlaceState.Own || Object.isNull(place.record))
      return null;
    try {
      return await this.openAsync(place.record, place.options, listener);
    }
    catch (error) {
      if ((await this.places.settleAsync(place.options)).state === TerminalHostPlaceState.Free)
        return null;
      throw error;
    }
  }

  private async startAsync(listener: IRuntimeClientListener, options: TerminalHostOptions): Promise<RuntimeClient> {
    await TerminalHostNames.requireUsableAsync(options);
    const watch = FolderWatch.open(this.dataDirectory.discoveryFolder, this.log);
    try {
      const processId = await this.starter.startAsync(this.executable, [this.entryPath, ...options.toArguments()], this.environment, this.dataDirectory.terminalHostLog);
      const deadline = Date.now() + this.launchTimeoutMilliseconds;
      let isLastRead = false;
      for (;;) {
        const { record } = await this.places.readAsync(options);
        if (record?.processId === processId)
          return await this.openAsync(record, options, listener);
        if (isLastRead)
          throw new TerminalHostUnreachedException();
        await watch.waitAsync(deadline - Date.now(), () => false);
        isLastRead = Date.now() >= deadline;
      }
    }
    finally {
      watch[Symbol.dispose]();
    }
  }

  private async openAsync(record: RuntimeDiscovery, options: TerminalHostOptions, listener: IRuntimeClientListener): Promise<RuntimeClient> {
    const endpoint = await OwnEndpoint.resolveAsync(record.endpoint, options.socket);
    const client = await RuntimeClient.connectAsync(endpoint, record.token, this.identity, this.clientName, listener, this.settings);
    this.connected = { client, record, options };
    return client;
  }
}
