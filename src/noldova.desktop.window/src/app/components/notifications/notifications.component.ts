/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Component, type Signal, type WritableSignal, afterRenderEffect, computed, inject, input, signal, untracked, viewChild } from "@angular/core";

import "@noldova/context.core";
import { OverlaySide, PopoverTriggerDirective, TooltipDirective } from "@noldova/ui.components.angular";

import { NotificationListService } from "../../services/notification-list.service.js";
import { NotificationService } from "../../services/notification.service.js";
import { Resources } from "../../../resources.js";
import { NotificationsPopoverComponent } from "../notifications-popover/notifications-popover.component.js";

@Component({
  selector: "nol-notifications",
  imports: [NotificationsPopoverComponent, PopoverTriggerDirective, TooltipDirective],
  templateUrl: "./notifications.component.html",
  styleUrl: "./notifications.component.css",
  host: {
    "(focusin)": "focused.set(true)",
    "(focusout)": "focused.set(false)"
  }
})
export class NotificationsComponent {
  private readonly notifications: NotificationService = inject(NotificationService);
  private readonly list: NotificationListService = inject(NotificationListService);

  private readonly trigger: Signal<PopoverTriggerDirective | undefined> = viewChild(PopoverTriggerDirective);

  protected readonly focused: WritableSignal<boolean> = signal(false);
  protected readonly resources: typeof Resources = Resources;
  protected readonly unread: Signal<number> = this.notifications.unreadCount;
  protected readonly isQuiet: Signal<boolean> = computed(() => this.notifications.state().isDoNotDisturb);
  protected readonly label: Signal<string> = computed(() => Resources.formatNotificationsLabel(this.unread(), this.isQuiet()));

  protected readonly isShown: Signal<boolean> = computed(() => !this.isUnreadOnly() || this.unread() > 0 || this.list.isAsked() || this.focused() || (this.trigger()?.isOpen() ?? false));

  public readonly side = input<OverlaySide>(OverlaySide.above);
  public readonly isUnreadOnly = input<boolean>(false);

  public constructor() {
    afterRenderEffect(() => {
      const trigger = this.trigger();
      if (!this.list.isAsked() || Object.isUndefined(trigger))
        return;
      untracked(() => {
        if (!trigger.isOpen())
          trigger.toggle();
        this.list.take();
      });
    });
  }

  protected markRead(): void {
    if (this.unread() > 0)
      this.notifications.markAllRead();
  }
}
