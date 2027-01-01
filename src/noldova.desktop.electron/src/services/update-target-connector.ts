/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";
import { Failure, FailureCode, ShellEvents, StopPolicy, type UpdateProcess } from "@noldova/desktop.protocol";
import { AttachOptions, DataDirectory, DiscoveryReader, type IRuntimeClientListener, KeyFolderNotPrivateException, NoRuntimeException, OwnershipLock,
  type ProcessPresence, RunningTerminalHost, type RuntimeDiscovery } from "@noldova/desktop.runtime";

import { UpdateRefusedException } from "../exceptions/update-refused.exception.js";
import { UpdateRuntimeNotFoundException } from "../exceptions/update-runtime-not-found.exception.js";
import { UpdateRuntimeNotReachedException } from "../exceptions/update-runtime-not-reached.exception.js";
import { UpdateRuntimeStillStartingException } from "../exceptions/update-runtime-still-starting.exception.js";
import { UpdateStopException } from "../exceptions/update-stop.exception.js";
import type { IRuntimeConnection } from "../interfaces/i-runtime-connection.js";
import type { IRuntimeLauncher } from "../interfaces/i-runtime-launcher.js";
import type { IUpdateTarget } from "../interfaces/i-update-target.js";
import { Resources } from "../resources.js";

export class UpdateTargetConnector {
  private readonly installationFolder: string;
  private readonly locate: (program: string) => string;
  private readonly createLauncher: (dataDirectory: DataDirectory) => IRuntimeLauncher;
  private readonly presence: Pick<ProcessPresence, "stampAsync">;
  private readonly now: () => number;
  private readonly wait: (milliseconds: number) => Promise<void>;
  private readonly listHostsAsync: (dataDirectory: DataDirectory) => Promise<readonly RunningTerminalHost[]>;
  private readonly platform: string;

  public constructor(
    installationFolder: string,
    locate: (program: string) => string,
    createLauncher: (dataDirectory: DataDirectory) => IRuntimeLauncher,
    presence: Pick<ProcessPresence, "stampAsync">,
    now: () => number,
    wait: (milliseconds: number) => Promise<void>,
    listHostsAsync: (dataDirectory: DataDirectory) => Promise<readonly RunningTerminalHost[]> = t => RunningTerminalHost.listAsync(t, process.emitWarning),
    platform: string = process.platform) {
    this.installationFolder = installationFolder;
    this.locate = locate;
    this.createLauncher = createLauncher;
    this.presence = presence;
    this.now = now;
    this.wait = wait;
    this.listHostsAsync = listHostsAsync;
    this.platform = platform;
  }

  public async connectAsync(root: string, onChange: () => void, onResumed: () => void): Promise<IUpdateTarget | null> {
    const dataDirectory = new DataDirectory(root);
    let connection: IRuntimeConnection | null = null;
    try {
      const holdsTerminals = (await this.listReplaceableHostsAsync(dataDirectory)).length > 0;
      const discovery = await this.findDiscoveryAsync(dataDirectory, root);
      const isRunning = !Object.isNull(discovery) && OwnershipLock.isOwned(dataDirectory);
      if (isRunning && !this.isInstalled(discovery) && holdsTerminals)
        throw new UpdateRefusedException(root, new Failure(FailureCode.Conflict, Resources.otherCopyHoldsDirectory));
      const starts = !isRunning && holdsTerminals;
      if (!starts && (Object.isNull(discovery) || !this.isInstalled(discovery)))
        return null;
      connection = await this.attachAsync(dataDirectory, UpdateTargetConnector.listen(onChange, onResumed), starts);
      if (Object.isNull(connection))
        return null;
      const current = await DiscoveryReader.readAsync(dataDirectory);
      const [runtime] = Object.isNull(current) ? [] : await this.presence.stampAsync([[current.processId, Resources.runtimeRole]]);
      if (Object.isUndefined(runtime))
        throw new UpdateRuntimeNotFoundException(root);
      return { dataDirectory: root, runtime, connection };
    }
    catch (error) {
      connection?.close();
      throw error instanceof UpdateStopException ? error : new UpdateRuntimeNotReachedException(root, new ExceptionOptions(error));
    }
  }

  public async requireListedAsync(root: string, processes: readonly UpdateProcess[]): Promise<void> {
    try {
      const hosts = await this.listReplaceableHostsAsync(new DataDirectory(root));
      if (hosts.some(t => !processes.some(u => u.processId === t.processId)))
        throw new UpdateRefusedException(root, new Failure(FailureCode.Conflict, Resources.terminalsOpenedMeanwhile));
    }
    catch (error) {
      throw error instanceof UpdateStopException ? error : new UpdateRuntimeNotReachedException(root, new ExceptionOptions(error));
    }
  }

  private static listen(onChange: () => void, onResumed: () => void): IRuntimeClientListener {
    return {
      onEvent: t => {
        if (t.name.equals(ShellEvents.work))
          onChange();
        else if (t.name.equals(ShellEvents.updateEnded))
          onResumed();
      },
      onDisconnected: () => {
        onChange();
        onResumed();
      }
    };
  }

  private async findDiscoveryAsync(dataDirectory: DataDirectory, root: string): Promise<RuntimeDiscovery | null> {
    const deadline = this.now() + Resources.runtimeStartWait;
    for (;;) {
      const discovery = await DiscoveryReader.readAsync(dataDirectory);
      if (!Object.isNull(discovery) || !OwnershipLock.isOwned(dataDirectory))
        return discovery;
      if (this.now() >= deadline)
        throw new UpdateRuntimeStillStartingException(root);
      await this.wait(Resources.runtimeStartInterval);
    }
  }

  private isInstalled(discovery: RuntimeDiscovery): boolean {
    return this.locate(discovery.executablePath) === this.installationFolder;
  }

  private async listReplaceableHostsAsync(dataDirectory: DataDirectory): Promise<readonly RunningTerminalHost[]> {
    const hosts = (await this.readHostsAsync(dataDirectory)).filter(t => Object.isNull(t.program) || this.locate(t.program) === this.installationFolder);
    if (this.platform === Resources.windowsPlatform && hosts.some(t => !t.isOfThisBuild))
      throw new UpdateRefusedException(dataDirectory.root, new Failure(FailureCode.Conflict, Resources.olderTerminalsHoldUpdate));
    return hosts.filter(t => t.isOfThisBuild);
  }

  private async readHostsAsync(dataDirectory: DataDirectory): Promise<readonly RunningTerminalHost[]> {
    try {
      return await this.listHostsAsync(dataDirectory);
    }
    catch (error) {
      throw error instanceof KeyFolderNotPrivateException
        ? new UpdateRefusedException(dataDirectory.root, new Failure(FailureCode.Unavailable, error.message), new ExceptionOptions(error))
        : error;
    }
  }

  private async attachAsync(dataDirectory: DataDirectory, listener: IRuntimeClientListener, starts: boolean): Promise<IRuntimeConnection | null> {
    try {
      return await this.createLauncher(dataDirectory).attachAsync(Resources.updateClientName, listener, StopPolicy.IfIdle, new AttachOptions(starts, false));
    }
    catch (error) {
      if (error instanceof NoRuntimeException)
        return null;
      throw error;
    }
  }
}
