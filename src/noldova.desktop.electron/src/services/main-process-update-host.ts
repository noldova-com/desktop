/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Installation, UpdateBarrier, UpdateBarrierStatus } from "@noldova/desktop.runtime";

import type { IUpdateHost } from "../interfaces/i-update-host.js";
import type { MainProcessUpdates } from "./main-process-updates.js";

export class MainProcessUpdateHost implements IUpdateHost {
  public readonly processId: number;
  private readonly installation: Installation;
  private readonly findUpdates: () => MainProcessUpdates;
  private readonly saveWindowsAsync: () => Promise<readonly string[]>;
  private readonly exit: () => void;

  public constructor(processId: number, installation: Installation, findUpdates: () => MainProcessUpdates, saveWindowsAsync: () => Promise<readonly string[]>, exit: () => void) {
    this.processId = processId;
    this.installation = installation;
    this.findUpdates = findUpdates;
    this.saveWindowsAsync = saveWindowsAsync;
    this.exit = exit;
  }

  public readBarrierAsync(): Promise<UpdateBarrier | null> {
    return this.installation.readAsync();
  }

  public async hasUpdateEndedAsync(): Promise<boolean> {
    const hasEnded = await this.installation.hasEndedAsync();
    if (hasEnded)
      await this.findUpdates().restart.whenRestartedAsync();
    return hasEnded;
  }

  public saveAsync(): Promise<readonly string[]> {
    return this.saveWindowsAsync();
  }

  public passBarrierAsync(status: UpdateBarrierStatus): Promise<boolean> {
    return this.findUpdates().askAsync(status);
  }

  public quit(): void {
    this.exit();
  }
}
