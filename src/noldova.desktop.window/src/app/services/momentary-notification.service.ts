/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Injectable, type Signal, type WritableSignal, signal } from "@angular/core";

import "@noldova/context.core";
import { Notification, type NotificationPost } from "@noldova/desktop.protocol";

import { Resources } from "../../resources.js";

@Injectable({ providedIn: "root" })
export class MomentaryNotificationService {
  private readonly notificationsValue: WritableSignal<readonly Notification[]> = signal([]);
  private sequence: number = 0;

  public readonly notifications: Signal<readonly Notification[]> = this.notificationsValue.asReadonly();

  public show(post: NotificationPost): () => void {
    const replaced = Object.isNull(post.key) ? undefined : this.notificationsValue().find(t => t.post.kind.text === post.kind.text && t.post.key === post.key);
    this.sequence++;
    const id = Object.isUndefined(replaced) ? Resources.formatMomentaryNotificationId(this.sequence) : replaced.id;
    const notification = new Notification(id, this.sequence, post, new Date().toISOString(), false);
    this.notificationsValue.update(t => [...t.filter(u => u !== replaced), notification]);
    return () => this.notificationsValue.update(t => t.filter(u => u !== notification));
  }

  public has(id: string): boolean {
    return this.notificationsValue().some(t => t.id === id);
  }

  public remove(id: string): void {
    if (this.has(id))
      this.notificationsValue.update(t => t.filter(u => u.id !== id));
  }
}
