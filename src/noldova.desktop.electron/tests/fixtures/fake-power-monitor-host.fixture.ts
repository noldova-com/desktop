/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IPowerMonitorHost } from "@noldova/desktop.electron";

import { ListenerRegistry } from "./listener-registry.fixture.js";

export class FakePowerMonitorHost implements IPowerMonitorHost {
  private readonly listeners: ListenerRegistry = new ListenerRegistry();

  public get count(): number {
    return this.listeners.count("shutdown");
  }

  public on(event: "shutdown" | "lock-screen" | "suspend", listener: () => void): this {
    this.listeners.add(event, listener);
    return this;
  }

  public lockScreen(): void {
    this.listeners.emit("lock-screen");
  }

  public suspend(): void {
    this.listeners.emit("suspend");
  }

  public shutDown(): void {
    this.listeners.emit("shutdown");
  }
}
