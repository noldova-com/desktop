/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { KeyChord } from "@noldova/desktop.protocol";

import type { INotificationHost } from "../interfaces/i-notification-host.js";
import type { ISystemNotification } from "../interfaces/i-system-notification.js";
import { Resources } from "../resources.js";
import { AppIcons } from "./app-icons.js";

export class TrayNotices {
  private readonly notifications: INotificationHost;
  private readonly platform: string;
  private readonly icons: AppIcons;
  private readonly reopen: () => void;
  private readonly log: (text: string) => void;
  private readonly replaced: Map<string, ISystemNotification> = new Map();
  private readonly now: () => number;
  private closeHint: ISystemNotification | undefined;
  private heldUntil: number;

  public constructor(notifications: INotificationHost, platform: string, icons: AppIcons, reopen: () => void, log: (text: string) => void, now: () => number) {
    this.notifications = notifications;
    this.platform = platform;
    this.icons = icons;
    this.reopen = reopen;
    this.log = log;
    this.now = now;
    this.closeHint = undefined;
    this.heldUntil = 0;
  }

  public showCloseHintAsync(): Promise<boolean> {
    if (!this.notifications.isSupported())
      return Promise.resolve(false);
    const shown = Promise.withResolvers<boolean>();
    const hint = this.notifications.create({ title: Resources.trayCloseHintTitle, body: Resources.formatTrayCloseHintBody(this.platform), ...AppIcons.describe(this.icons.notification), silent: true });
    const release = (): void => {
      if (this.closeHint === hint)
        this.closeHint = undefined;
    };
    hint.on(Resources.showEvent, () => shown.resolve(true));
    hint.on(Resources.clickEvent, () => {
      release();
      this.reopen();
    });
    hint.on(Resources.failedEvent, (_event, error) => {
      release();
      this.log(Resources.formatTrayCloseHintFailed(error));
      shown.resolve(false);
    });
    this.closeHint = hint;
    hint.show();
    return shown.promise;
  }

  public showStopKeyNotice(key: KeyChord): void {
    this.showInPlace(Resources.stopKeyRefusedTitle, Resources.formatStopKeyRefusedBody(key.label(this.platform), this.platform), t => Resources.formatStopKeyNoticeFailed(t));
  }

  public showStoppedNotice(key: KeyChord): void {
    const at = this.now();
    const isHeld = at < this.heldUntil;
    this.heldUntil = at + Resources.heldKeyMilliseconds;
    if (isHeld)
      return;
    this.showInPlace(Resources.agentsStoppedTitle, Resources.formatAgentsStoppedBody(key.label(this.platform)), t => Resources.formatAgentsStoppedNoticeFailed(t));
  }

  public close(): void {
    this.closeHint?.close();
    this.replaced.forEach(t => t.close());
  }

  private showInPlace(title: string, body: string, describeFailure: (reason: string) => string): void {
    if (!this.notifications.isSupported())
      return;
    const notice = this.notifications.create({ title, body, ...AppIcons.describe(this.icons.notification), silent: true });
    const release = (): void => {
      if (this.replaced.get(title) === notice)
        this.replaced.delete(title);
    };
    notice.on(Resources.clickEvent, () => {
      release();
      this.reopen();
    });
    notice.on(Resources.failedEvent, (_event, error) => {
      release();
      this.log(describeFailure(error));
    });
    this.replaced.get(title)?.close();
    this.replaced.set(title, notice);
    notice.show();
  }
}
