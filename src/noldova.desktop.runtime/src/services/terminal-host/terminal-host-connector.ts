/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { BuildIdentity } from "@noldova/desktop.protocol";

import { ConnectionException } from "../../exceptions/connection.exception.js";
import { RuntimeUnreachableException } from "../../exceptions/runtime-unreachable.exception.js";
import { TerminalHostUnreachedException } from "../../exceptions/terminal-host-unreached.exception.js";
import type { IProcessStarter } from "../../interfaces/i-process-starter.js";
import type { IRuntimeClientListener } from "../../interfaces/i-runtime-client-listener.js";
import type { ITerminalHostConnector } from "../../interfaces/i-terminal-host-connector.js";
import type { ClientSettings } from "../../models/client-settings.js";
import { Endpoint } from "../../models/endpoint.js";
import type { RuntimeDiscovery } from "../../models/runtime-discovery.js";
import { TerminalHostOptions } from "../../models/terminal-host-options.js";
import { Resources } from "../../resources.js";
import { RuntimeClient } from "../client/runtime-client.js";
import type { DataDirectory } from "../data-directory/data-directory.js";
import { DiscoveryReader } from "../discovery/discovery.reader.js";
import { FolderWatch } from "../files/folder-watch.js";
import { ProcessSignals } from "../process/process-signals.js";
import { TerminalHostEntry } from "./terminal-host-entry.js";

export class TerminalHostConnector implements ITerminalHostConnector {
  private readonly dataDirectory: DataDirectory;
  private readonly platform: string;
  private readonly environment: NodeJS.ProcessEnv;
  private readonly starter: IProcessStarter;
  private readonly identity: BuildIdentity;
  private readonly settings: ClientSettings;
  private readonly log: (text: string) => void;
  private readonly executable: string;
  private readonly entryPath: string;
  private readonly idleGraceMilliseconds: number;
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
    this.idleGraceMilliseconds = idleGraceMilliseconds;
    this.launchTimeoutMilliseconds = launchTimeoutMilliseconds;
  }

  public async connectAsync(listener: IRuntimeClientListener): Promise<RuntimeClient> {
    return await this.findAsync(listener) ?? await this.startAsync(listener);
  }

  public async findAsync(listener: IRuntimeClientListener): Promise<RuntimeClient | null> {
    const running = await DiscoveryReader.readFileAsync(this.dataDirectory.terminalHostFile, this.platform);
    return Object.isNull(running) ? null : await this.tryConnectAsync(running, listener);
  }

  public async readProcessIdAsync(): Promise<number | null> {
    const running = await DiscoveryReader.readFileAsync(this.dataDirectory.terminalHostFile, this.platform);
    return running?.processId ?? null;
  }

  private async startAsync(listener: IRuntimeClientListener): Promise<RuntimeClient> {
    const options = new TerminalHostOptions(this.dataDirectory, this.idleGraceMilliseconds);
    const watch = FolderWatch.open(this.dataDirectory.discoveryFolder, this.log);
    try {
      const processId = await this.starter.startAsync(this.executable, [this.entryPath, ...options.toArguments()], this.environment, this.dataDirectory.terminalHostLog);
      const deadline = Date.now() + this.launchTimeoutMilliseconds;
      let isLastRead = false;
      for (;;) {
        const discovery = await DiscoveryReader.readFileAsync(this.dataDirectory.terminalHostFile, this.platform);
        if (discovery?.processId === processId)
          return await RuntimeClient.connectAsync(Endpoint.parse(discovery.endpoint), discovery.token, this.identity, Resources.terminalHostClientName, listener, this.settings);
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

  private async tryConnectAsync(discovery: RuntimeDiscovery, listener: IRuntimeClientListener): Promise<RuntimeClient | null> {
    try {
      return await RuntimeClient.connectAsync(Endpoint.parse(discovery.endpoint), discovery.token, this.identity, Resources.terminalHostClientName, listener, this.settings);
    }
    catch (error) {
      if (error instanceof RuntimeUnreachableException) {
        if (ProcessSignals.isRunning(discovery.processId))
          this.log(Resources.formatTerminalHostUnreachable(discovery.processId, String(error)));
        return null;
      }
      if (error instanceof ConnectionException && Object.isNull(error.failure) && !ProcessSignals.isRunning(discovery.processId))
        return null;
      throw error;
    }
  }
}
