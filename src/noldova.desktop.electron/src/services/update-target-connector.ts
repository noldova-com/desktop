/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";
import { Failure, FailureCode, ShellEvents, StopPolicy } from "@noldova/desktop.protocol";
import { AttachOptions, DataDirectory, DiscoveryReader, type IRuntimeClientListener, NoRuntimeException, OwnershipLock, type ProcessPresence,
  type RuntimeDiscovery } from "@noldova/desktop.runtime";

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

  public constructor(
    installationFolder: string,
    locate: (program: string) => string,
    createLauncher: (dataDirectory: DataDirectory) => IRuntimeLauncher,
    presence: Pick<ProcessPresence, "stampAsync">,
    now: () => number,
    wait: (milliseconds: number) => Promise<void>) {
    this.installationFolder = installationFolder;
    this.locate = locate;
    this.createLauncher = createLauncher;
    this.presence = presence;
    this.now = now;
    this.wait = wait;
  }

  public async connectAsync(root: string, onChange: () => void, onResumed: () => void): Promise<IUpdateTarget | null> {
    const dataDirectory = new DataDirectory(root);
    let connection: IRuntimeConnection | null = null;
    try {
      const discovery = await this.findDiscoveryAsync(dataDirectory, root);
      const isRunning = !Object.isNull(discovery) && OwnershipLock.isOwned(dataDirectory);
      if (isRunning && !this.isInstalled(discovery) && await this.holdsTerminalsAsync(dataDirectory))
        throw new UpdateRefusedException(root, new Failure(FailureCode.Conflict, Resources.otherCopyHoldsDirectory));
      const starts = !isRunning && await this.holdsTerminalsAsync(dataDirectory);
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

  private async holdsTerminalsAsync(dataDirectory: DataDirectory): Promise<boolean> {
    const instance = path.basename(this.installationFolder);
    const separate = path.join(dataDirectory.discoveryFolder, instance + path.extname(dataDirectory.terminalHostFile));
    const owned = OwnershipLock.isOwned(new DataDirectory(path.join(dataDirectory.terminalHostFolder, instance)));
    for (const file of owned ? [separate, dataDirectory.terminalHostFile] : [dataDirectory.terminalHostFile]) {
      const host = await DiscoveryReader.readFileAsync(file);
      if (!Object.isNull(host) && this.isInstalled(host) && (await this.presence.stampAsync([[host.processId, Resources.terminalHostRole]])).length > 0)
        return true;
    }
    return false;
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
