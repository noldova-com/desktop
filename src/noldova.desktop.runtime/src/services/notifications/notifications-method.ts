/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonValue } from "@noldova/context.json";
import { NotificationState, NotificationsQuery } from "@noldova/desktop.protocol";

import type { IMethodHandler } from "../../interfaces/i-method-handler.js";
import type { RequestContext } from "../../models/request-context.js";
import type { NotificationCenter } from "./notification-center.js";
import type { NotificationSettings } from "./notification-settings.js";

export class NotificationsMethod implements IMethodHandler {
  private readonly notifications: NotificationCenter;
  private readonly settings: NotificationSettings;
  private readonly onWindowRead: () => void;

  public constructor(notifications: NotificationCenter, settings: NotificationSettings, onWindowRead: () => void) {
    this.notifications = notifications;
    this.settings = settings;
    this.onWindowRead = onWindowRead;
  }

  public async handleAsync(context: RequestContext): Promise<JsonValue> {
    const query = NotificationsQuery.fromJson(context.payload);
    const state = new NotificationState(this.notifications.list.notifications, this.settings.isQuiet(query.device), this.settings.mutedModules, this.notifications.sequence).toJson();
    if (!Object.isNull(context.window))
      this.onWindowRead();
    return state;
  }
}
