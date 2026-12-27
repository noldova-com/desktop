/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonValue } from "@noldova/context.json";
import { Failure, FailureCode, NotificationState, NotificationsQuery, SettingKey, SettingValue, ShellMethods, WorkReport } from "@noldova/desktop.protocol";
import { ShellSettings } from "@noldova/desktop.runtime";

import type { KnownDevice } from "../models/known-device.js";
import type { WindowRegistry } from "../models/window-registry.js";
import { Resources } from "../resources.js";
import type { DeviceSettingFollower } from "./device-setting-follower.js";
import type { DeviceState } from "./device-state.js";
import type { RuntimeCaller } from "./runtime-caller.js";
import type { SystemNotifier } from "./system-notifier.js";
import type { TrayController } from "./tray-controller.js";

export class TrayRefresher {
  private readonly tray: TrayController;
  private readonly settings: readonly DeviceSettingFollower[];
  private readonly deviceState: DeviceState;
  private readonly windows: WindowRegistry;
  private readonly runtime: RuntimeCaller;
  private readonly device: KnownDevice;
  private readonly notifier: SystemNotifier;
  private readonly delayAsync: (milliseconds: number) => Promise<void>;
  private readonly log: (text: string) => void;

  public constructor(tray: TrayController, settings: readonly DeviceSettingFollower[], deviceState: DeviceState, windows: WindowRegistry, runtime: RuntimeCaller, device: KnownDevice, notifier: SystemNotifier,
    delayAsync: (milliseconds: number) => Promise<void>, log: (text: string) => void) {
    this.tray = tray;
    this.settings = settings;
    this.deviceState = deviceState;
    this.windows = windows;
    this.runtime = runtime;
    this.device = device;
    this.notifier = notifier;
    this.delayAsync = delayAsync;
    this.log = log;
  }

  public async refreshAsync(): Promise<void> {
    const { connection, epoch } = this.notifier;
    const device = await this.device.readAsync();
    if (Object.isNull(device))
      return;
    const [work] = await Promise.all([
      this.runtime.callAsync(ShellMethods.work, null),
      this.showNotificationsAsync(epoch, device),
      ...this.settings.map(t => t.refreshAsync(device))
    ]);
    if (connection !== this.notifier.connection)
      return;
    try {
      if (!work.hasFailed)
        this.tray.receiveWork(WorkReport.fromJson(work.payload));
    }
    catch (error) {
      this.log(Resources.formatTrayStateNotRead(String(error)));
    }
  }

  public async readNotificationsAsync(): Promise<void> {
    const epoch = this.notifier.epoch;
    const device = await this.device.readAsync();
    if (!Object.isNull(device))
      await this.showNotificationsAsync(epoch, device);
  }

  public async setDoNotDisturbAsync(isOn: boolean): Promise<void> {
    const device = await this.device.readAsync();
    const failure = Object.isNull(device)
      ? new Failure(FailureCode.Unavailable, Resources.deviceNotIdentified)
      : (await this.runtime.callAsync(ShellMethods.setSetting, new SettingValue(new SettingKey(ShellSettings.doNotDisturb, null, device), isOn).toJson())).failure;
    if (Object.isUndefined(failure))
      return;
    this.log(Resources.formatDoNotDisturbNotSet(failure.message));
    this.tray.rebuildMenu();
  }

  public followTrayIconSetting(value: JsonValue): void {
    this.tray.setEnabled(value === true);
  }

  public rememberTrayIconChoice(choice: JsonValue): void {
    void this.deviceState.rememberAsync(Resources.trayIconStateKey, choice);
  }

  public changeHost(isAvailable: boolean): void {
    this.tray.setHostAvailable(isAvailable);
    this.windows.sendToAll(Resources.trayAvailableChannel, isAvailable);
  }

  private async showNotificationsAsync(epoch: number, device: string): Promise<void> {
    const response = await this.runtime.callAsync(ShellMethods.notifications, new NotificationsQuery(device).toJson());
    if (epoch !== this.notifier.epoch)
      return;
    if (response.hasFailed) {
      void this.readAgainAsync(epoch, device);
      return;
    }
    try {
      const state = NotificationState.fromJson(response.payload);
      this.tray.receiveNotifications(state);
      if (this.windows.size === 0)
        this.notifier.resume(epoch, device, state.sequence);
    }
    catch (error) {
      this.log(Resources.formatTrayStateNotRead(String(error)));
    }
  }

  private async readAgainAsync(epoch: number, device: string): Promise<void> {
    await this.delayAsync(Resources.notificationsRetryDelay);
    if (epoch === this.notifier.epoch && this.windows.size === 0 && this.notifier.isWaiting)
      await this.showNotificationsAsync(epoch, device);
  }
}
