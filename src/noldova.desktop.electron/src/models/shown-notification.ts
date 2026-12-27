/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Notification } from "@noldova/desktop.protocol";

import type { ISystemNotification } from "../interfaces/i-system-notification.js";

export class ShownNotification {
  private readonly shown: ISystemNotification;
  private isClosed: boolean = false;

  public posted: Notification;

  public constructor(posted: Notification, shown: ISystemNotification) {
    this.posted = posted;
    this.shown = shown;
  }

  public markClosed(): void {
    this.isClosed = true;
  }

  public close(): void {
    if (!this.isClosed)
      this.shown.close();
  }
}
