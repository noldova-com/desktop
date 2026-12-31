/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";
import path from "node:path";

import "@noldova/context.core";
import { type BuildIdentity, FailureCode, NotificationPost, NotificationSeverity, ShellNotifications } from "@noldova/desktop.protocol";

import { ConnectionException } from "../../exceptions/connection.exception.js";
import { ConnectionRefusedException } from "../../exceptions/connection-refused.exception.js";
import { EndpointRefusedException } from "../../exceptions/endpoint-refused.exception.js";
import { RuntimeUnreachableException } from "../../exceptions/runtime-unreachable.exception.js";
import { TerminalHostUnreachedException } from "../../exceptions/terminal-host-unreached.exception.js";
import type { IProcessStarter } from "../../interfaces/i-process-starter.js";
import type { IRuntimeClientListener } from "../../interfaces/i-runtime-client-listener.js";
import type { ITerminalHostConnector } from "../../interfaces/i-terminal-host-connector.js";
import { AppImageSource } from "../../models/app-image-source.js";
import type { ClientSettings } from "../../models/client-settings.js";
import type { RuntimeDiscovery } from "../../models/runtime-discovery.js";
import { TerminalHostOptions } from "../../models/terminal-host-options.js";
import { Resources } from "../../resources.js";
import { OwnEndpoint } from "../client/own-endpoint.js";
import { RuntimeClient } from "../client/runtime-client.js";
import { DataDirectory } from "../data-directory/data-directory.js";
import { DiscoveryReader } from "../discovery/discovery.reader.js";
import { FolderWatch } from "../files/folder-watch.js";
import { Installation } from "../installation/installation.js";
import { OwnershipLock } from "../ownership/ownership-lock.js";
import { ProcessSignals } from "../process/process-signals.js";
import { TerminalHostEntry } from "./terminal-host-entry.js";

export class TerminalHostConnector implements ITerminalHostConnector {
  public notify: ((post: NotificationPost) => void) | null = null;

  private readonly clientName: string = Resources.formatTerminalHostClient(randomUUID());
  private readonly separate: TerminalHostOptions;
  private readonly primary: TerminalHostOptions;
  private connected: readonly [RuntimeClient, number] | null = null;
  private warned: boolean = false;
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
    const instance = path.basename(Installation.locate(dataDirectory.root, this.program, platform));
    this.primary = new TerminalHostOptions(dataDirectory, idleGraceMilliseconds);
    this.separate = new TerminalHostOptions(dataDirectory, idleGraceMilliseconds, undefined, instance);
    this.launchTimeoutMilliseconds = launchTimeoutMilliseconds;
  }

  public async connectAsync(listener: IRuntimeClientListener): Promise<RuntimeClient> {
    const found = await this.locateAsync(listener);
    return found instanceof TerminalHostOptions ? this.startAsync(listener, found) : found;
  }

  public async findAsync(listener: IRuntimeClientListener): Promise<RuntimeClient | null> {
    const found = await this.locateAsync(listener, true);
    return found instanceof TerminalHostOptions ? null : found;
  }

  public async readProcessIdAsync(): Promise<number | null> {
    if (!Object.isNull(this.connected) && this.connected[0].isConnected)
      return this.connected[1];
    const own = await this.readSeparateAsync();
    if (own?.executablePath === this.program && ProcessSignals.isRunning(own.processId))
      return own.processId;
    const running = await DiscoveryReader.readFileAsync(this.primary.discoveryFile, this.platform);
    return running?.executablePath === this.program ? running.processId : null;
  }

  private async readSeparateAsync(): Promise<RuntimeDiscovery | null> {
    if (!TerminalHostConnector.isHeld(this.separate))
      return null;
    return DiscoveryReader.readFileAsync(this.separate.discoveryFile, this.platform);
  }

  private async locateAsync(listener: IRuntimeClientListener, onlyFinds: boolean = false): Promise<RuntimeClient | TerminalHostOptions> {
    const own = await this.readSeparateAsync();
    if (!Object.isNull(own)) {
      const client = await this.tryConnectAsync(own, this.separate, listener, onlyFinds);
      if (!Object.isNull(client)) {
        const running = await DiscoveryReader.readFileAsync(this.primary.discoveryFile, this.platform).catch(() => {
          this.log(Resources.primaryHostUnreadable);
          return null;
        });
        if (!Object.isNull(running) && ProcessSignals.isRunning(running.processId))
          this.warn();
        return client;
      }
    }
    const running = await DiscoveryReader.readFileAsync(this.primary.discoveryFile, this.platform);
    if (Object.isNull(running))
      return this.primary;
    try {
      return await this.tryConnectAsync(running, this.primary, listener, onlyFinds) ?? this.primary;
    }
    catch (error) {
      if (!(error instanceof ConnectionRefusedException) || error.failure?.code !== FailureCode.Unauthorized
        || error.message !== Resources.runtimeRefused || running.executablePath === this.program)
        throw error;
      this.warn();
      return this.separate;
    }
  }

  private warn(): void {
    if (!this.warned) {
      this.warned = true;
      this.notify?.(new NotificationPost(ShellNotifications.otherTerminals, Resources.terminalHostClientName, Resources.otherTerminalsTitle,
        Resources.otherTerminalsText, NotificationSeverity.Warning, null, [], null));
    }
  }

  private async startAsync(listener: IRuntimeClientListener, options: TerminalHostOptions): Promise<RuntimeClient> {
    const watch = FolderWatch.open(this.dataDirectory.discoveryFolder, this.log);
    try {
      const processId = await this.starter.startAsync(this.executable, [this.entryPath, ...options.toArguments()], this.environment, this.dataDirectory.terminalHostLog);
      const deadline = Date.now() + this.launchTimeoutMilliseconds;
      let isLastRead = false;
      for (;;) {
        const discovery = options === this.separate ? await this.readSeparateAsync() : await DiscoveryReader.readFileAsync(options.discoveryFile, this.platform);
        if (discovery?.processId === processId)
          return await this.openAsync(discovery, options, listener);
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

  private static isHeld(options: TerminalHostOptions): boolean {
    return OwnershipLock.isOwned(new DataDirectory(path.dirname(options.libraryFolder)));
  }

  private async openAsync(discovery: RuntimeDiscovery, options: TerminalHostOptions, listener: IRuntimeClientListener): Promise<RuntimeClient> {
    const endpoint = await OwnEndpoint.resolveAsync(discovery.endpoint, options.socket);
    const client = await RuntimeClient.connectAsync(endpoint, discovery.token, this.identity, this.clientName, listener, this.settings);
    this.connected = [client, discovery.processId];
    return client;
  }

  private async tryConnectAsync(discovery: RuntimeDiscovery, options: TerminalHostOptions, listener: IRuntimeClientListener, onlyFinds: boolean): Promise<RuntimeClient | null> {
    try {
      return await this.openAsync(discovery, options, listener);
    }
    catch (error) {
      const isRunning = ProcessSignals.isRunning(discovery.processId);
      const isUnreachable = error instanceof RuntimeUnreachableException;
      const mayHoldNoLock = isUnreachable && isRunning && discovery.build !== this.identity.fingerprint;
      if (onlyFinds && (mayHoldNoLock || TerminalHostConnector.isHeld(options)))
        throw error;
      if (isUnreachable) {
        if (isRunning)
          this.log(Resources.formatTerminalHostUnreachable(discovery.processId, String(error)));
        return null;
      }
      if ((error instanceof EndpointRefusedException || error instanceof ConnectionException && Object.isNull(error.failure)) && !isRunning)
        return null;
      throw error;
    }
  }
}
