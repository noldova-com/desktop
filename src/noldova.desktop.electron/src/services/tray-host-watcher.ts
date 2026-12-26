/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IProgramHost } from "../interfaces/i-program-host.js";
import { Resources } from "../resources.js";
import { SessionBusWatcher } from "./session-bus-watcher.js";

export class TrayHostWatcher {
  private readonly isLinux: boolean;
  private readonly bus: SessionBusWatcher;
  private readonly onChange: (isAvailable: boolean) => void;
  private available: boolean;

  public constructor(platform: string, programs: IProgramHost, environment: NodeJS.ProcessEnv, delayAsync: (milliseconds: number) => Promise<void>, onChange: (isAvailable: boolean) => void) {
    this.isLinux = platform === Resources.linuxPlatform;
    this.bus = new SessionBusWatcher(programs, environment, delayAsync, Resources.trayHostMonitorArguments, Resources.trayHostQueryArguments,
      t => this.set(t === Resources.trayHostRegisteredAnswer));
    this.onChange = onChange;
    this.available = !this.isLinux;
  }

  public get isAvailable(): boolean {
    return this.available;
  }

  public start(): void {
    if (this.isLinux)
      this.bus.start();
  }

  public stop(): void {
    this.bus.stop();
  }

  private set(isAvailable: boolean): void {
    if (isAvailable === this.available)
      return;
    this.available = isAvailable;
    this.onChange(isAvailable);
  }
}
