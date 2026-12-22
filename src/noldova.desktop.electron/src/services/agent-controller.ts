/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { AgentControlState, CommandRun, type Failure, type QualifiedName, ShellMethods } from "@noldova/desktop.protocol";
import { ShellCommands } from "@noldova/desktop.runtime";

import { Resources } from "../resources.js";
import type { DeviceSettingFollower } from "./device-setting-follower.js";
import type { RuntimeCaller } from "./runtime-caller.js";
import type { StopKeyController } from "./stop-key-controller.js";
import type { TrayController } from "./tray-controller.js";

export class AgentController {
  private readonly runtime: RuntimeCaller;
  private readonly stopKey: StopKeyController;
  private readonly tray: TrayController;
  private readonly keyBindings: DeviceSettingFollower;
  private readonly log: (text: string) => void;
  private epoch: number;
  private isStopped: boolean | null;
  private pendingStops: number;
  private unnamedStops: number;

  public constructor(runtime: RuntimeCaller, stopKey: StopKeyController, tray: TrayController, keyBindings: DeviceSettingFollower, log: (text: string) => void) {
    this.runtime = runtime;
    this.stopKey = stopKey;
    this.tray = tray;
    this.keyBindings = keyBindings;
    this.log = log;
    this.epoch = 0;
    this.isStopped = null;
    this.pendingStops = 0;
    this.unnamedStops = 0;
  }

  public async refreshAsync(): Promise<void> {
    const epoch = ++this.epoch;
    const [control] = await Promise.all([this.runtime.callAsync(ShellMethods.agentControl, null), this.keyBindings.refreshAsync(null)]);
    if (epoch !== this.epoch)
      return;
    const failure = control.failure;
    if (Object.isUndefined(failure))
      this.receive(control.payload);
    else
      this.log(Resources.formatAgentControlNotRead(failure.message));
  }

  public receiveChange(payload: unknown): void {
    this.epoch++;
    this.receive(payload);
  }

  public disconnect(): void {
    this.epoch++;
    this.isStopped = null;
    this.stopKey.receiveActing(false);
  }

  public async stopAsync(source: string): Promise<boolean> {
    this.pendingStops++;
    const failure = await this.callCommandAsync(ShellCommands.stopAgentControl);
    this.pendingStops--;
    if (Object.isUndefined(failure))
      this.nameStop(source);
    else if (!this.hasStopped())
      this.logFailure(ShellCommands.stopAgentControl, failure);
    this.nameCommandStops();
    return Object.isUndefined(failure) || this.hasStopped();
  }

  public async runCommandAsync(command: QualifiedName): Promise<void> {
    const failure = await this.callCommandAsync(command);
    if (!Object.isUndefined(failure))
      this.logFailure(command, failure);
  }

  private async callCommandAsync(command: QualifiedName): Promise<Failure | undefined> {
    return (await this.runtime.callAsync(ShellMethods.runCommand, new CommandRun(command, null).toJson())).failure;
  }

  private logFailure(command: QualifiedName, failure: Failure): void {
    this.log(Resources.formatAgentCommandFailed(command.text, failure.message));
  }

  private hasStopped(): boolean {
    return this.isStopped === true;
  }

  private receive(payload: unknown): void {
    try {
      const state = AgentControlState.fromJson(payload);
      this.stopKey.receiveActing(state.isActing);
      this.tray.receiveAgentControl(state);
      this.noteStop(state.isStopped);
    }
    catch (error) {
      this.log(Resources.formatAgentControlNotRead(String(error)));
    }
  }

  private noteStop(isStopped: boolean): void {
    if (this.isStopped === false && isStopped)
      this.unnamedStops++;
    this.isStopped = isStopped;
    this.nameCommandStops();
  }

  private nameStop(source: string): void {
    if (this.unnamedStops > 0)
      this.unnamedStops--;
    else {
      this.epoch++;
      this.isStopped = true;
    }
    this.log(Resources.formatAgentsStopped(source));
  }

  private nameCommandStops(): void {
    if (this.pendingStops > 0)
      return;
    for (; this.unnamedStops > 0; this.unnamedStops--)
      this.log(Resources.formatAgentsStopped(Resources.stopSourceCommand));
  }
}
