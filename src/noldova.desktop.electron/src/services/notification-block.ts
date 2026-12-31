/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { INotificationHost } from "../interfaces/i-notification-host.js";
import { Resources } from "../resources.js";
import type { DeviceState } from "./device-state.js";

export class NotificationBlock {
  private readonly host: INotificationHost;
  private readonly state: DeviceState;
  private readonly log: (text: string) => void;
  private readonly onChange: (isBlocked: boolean) => void;
  private isBlocked: boolean = false;
  private hasFailed: boolean = false;
  private checks: number = 0;
  private answered: number = 0;
  private status: number | null = null;
  private earlier: Promise<boolean> | undefined;
  private hasSent: boolean = false;

  public constructor(host: INotificationHost, state: DeviceState, log: (text: string) => void, onChange: (isBlocked: boolean) => void) {
    this.host = host;
    this.state = state;
    this.log = log;
    this.onChange = onChange;
    this.earlier = undefined;
  }

  public async noteSentAsync(): Promise<void> {
    if (this.hasSent || Object.isUndefined(this.host.readStatusAsync))
      return;
    this.hasSent = true;
    if (!await this.readSentEarlierAsync())
      await this.state.rememberAsync(Resources.notificationSentKey, true);
  }

  public async checkAsync(): Promise<boolean> {
    const check = ++this.checks;
    const status = await this.readAsync();
    const wasSentEarlier = await this.readSentEarlierAsync();
    if (status === Resources.notificationsAllowedStatus && (await this.state.readAsync())[Resources.notificationsAllowedKey] !== true)
      await this.state.rememberAsync(Resources.notificationsAllowedKey, true);
    const wasAllowed = (await this.state.readAsync())[Resources.notificationsAllowedKey] === true;
    if (check > this.answered) {
      this.answered = check;
      this.status = status;
    }
    const isBlocked = this.status === Resources.notificationsDeniedStatus && (wasAllowed || wasSentEarlier);
    if (isBlocked !== this.isBlocked) {
      this.isBlocked = isBlocked;
      this.onChange(isBlocked);
    }
    return this.isBlocked;
  }

  public async openSettingsAsync(): Promise<boolean> {
    if (Object.isUndefined(this.host.openSettingsAsync))
      return false;
    try {
      await this.host.openSettingsAsync();
      return true;
    }
    catch (error) {
      this.log(Resources.formatNotificationSettingsNotOpened(String(error)));
      return false;
    }
  }

  private async readAsync(): Promise<number | null> {
    if (Object.isUndefined(this.host.readStatusAsync))
      return null;
    try {
      return await this.host.readStatusAsync();
    }
    catch (error) {
      if (!this.hasFailed)
        this.log(Resources.formatNotificationStatusNotRead(String(error)));
      this.hasFailed = true;
      return null;
    }
  }

  private readSentEarlierAsync(): Promise<boolean> {
    this.earlier ??= this.state.readAsync().then(t => t[Resources.notificationSentKey] === true);
    return this.earlier;
  }
}
