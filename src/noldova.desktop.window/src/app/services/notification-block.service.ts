/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DestroyRef, ErrorHandler, Injectable, type Signal, type WritableSignal, inject, signal } from "@angular/core";

import { SettingNoteAction } from "../models/setting-note-action.js";
import { Resources } from "../../resources.js";
import { PreloadBridgeService } from "./preload-bridge.service.js";
import { SettingNoteService } from "./setting-note.service.js";

@Injectable({ providedIn: "root" })
export class NotificationBlockService {
  private readonly bridge: PreloadBridgeService = inject(PreloadBridgeService);
  private readonly notes: SettingNoteService = inject(SettingNoteService);
  private readonly blocked: WritableSignal<boolean> = signal(false);

  public readonly isBlocked: Signal<boolean> = this.blocked.asReadonly();

  public constructor() {
    const errors = inject(ErrorHandler);
    let isSettled = false;
    const stop = this.bridge.onNotificationsBlocked(t => {
      isSettled = true;
      this.show(t);
    });
    inject(DestroyRef).onDestroy(() => {
      isSettled = true;
      stop();
    });
    void this.bridge.readNotificationsBlockedAsync().then(t => {
      if (!isSettled)
        this.show(t);
    }, (error: unknown) => errors.handleError(error));
  }

  public openSettingsAsync(): Promise<boolean> {
    return this.bridge.openNotificationSettingsAsync();
  }

  private show(isBlocked: boolean): void {
    if (isBlocked === this.blocked())
      return;
    this.blocked.set(isBlocked);
    this.notes.set(Resources.doNotDisturbSetting, isBlocked ? Resources.notificationsBlockedNote : null,
      isBlocked ? new SettingNoteAction(Resources.openNotificationSettingsTitle, Resources.openNotificationSettingsCommand) : null);
  }
}
