/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { NotificationConstructorOptions } from "electron";

import type { INotificationHost } from "../interfaces/i-notification-host.js";
import type { ISystemNotification } from "../interfaces/i-system-notification.js";

export class SentNotificationHost implements INotificationHost {
  private readonly host: INotificationHost;
  private readonly onSent: () => void;

  public constructor(host: INotificationHost, onSent: () => void) {
    this.host = host;
    this.onSent = onSent;
  }

  public isSupported(): boolean {
    return this.host.isSupported();
  }

  public create(options: NotificationConstructorOptions): ISystemNotification {
    const notification = this.host.create(options);
    const show = notification.show.bind(notification);
    notification.show = () => {
      show();
      this.onSent();
    };
    return notification;
  }
}
