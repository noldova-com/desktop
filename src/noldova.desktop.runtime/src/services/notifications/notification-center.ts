/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Notification, NotificationList, NotificationPost } from "@noldova/desktop.protocol";

import { NotificationKindChangedException } from "../../exceptions/notification-kind-changed.exception.js";
import { Registration } from "../../models/registration.js";
import { Resources } from "../../resources.js";

export class NotificationCenter {
  private readonly publish: (list: NotificationList) => void;
  private readonly now: () => Date;
  private readonly createId: () => string;
  private readonly seenListeners: Set<(notification: Notification) => void> = new Set<(notification: Notification) => void>();
  private entries: readonly Notification[] = [];
  private lastSequence: number = 0;

  public constructor(publish: (list: NotificationList) => void, now: () => Date, createId: () => string) {
    this.publish = publish;
    this.now = now;
    this.createId = createId;
  }

  public get list(): NotificationList {
    return new NotificationList(this.entries);
  }

  public get sequence(): number {
    return this.lastSequence;
  }

  public onSeen(listener: (notification: Notification) => void): Registration {
    const entry = (notification: Notification): void => listener(notification);
    this.seenListeners.add(entry);
    return new Registration(() => this.seenListeners.delete(entry));
  }

  public find(id: string): Notification | undefined {
    return this.entries.find(t => t.id === id);
  }

  public post(post: NotificationPost, windowKey: string | null = null): string {
    const replaced = Object.isNull(post.key) ? undefined : this.entries.find(t => t.post.kind.text === post.kind.text && t.post.key === post.key);
    const id = replaced?.id ?? this.createId();
    const posted = new Notification(id, ++this.lastSequence, post, this.now().toISOString(), false, windowKey);
    this.entries = NotificationCenter.trim([posted, ...this.entries.filter(t => t.id !== id)]);
    this.publish(this.list);
    return id;
  }

  public update(id: string, post: NotificationPost, sequence: number | null = null): boolean {
    const current = this.find(id);
    if (Object.isUndefined(current) || !NotificationCenter.isPost(current, sequence))
      return false;
    if (current.post.kind.text !== post.kind.text)
      throw new NotificationKindChangedException(id, current.post.kind.text);

    this.entries = this.entries.map(t => t.id === id ? new Notification(id, t.sequence, post, t.postedAt, t.isRead, t.windowKey) : t);
    this.publish(this.list);
    return true;
  }

  public republish(): void {
    this.publish(this.list);
  }

  public markAllRead(): void {
    const unread = this.entries.filter(t => !t.isRead);
    if (unread.length === 0)
      return;
    this.entries = this.entries.map(t => t.isRead ? t : new Notification(t.id, t.sequence, t.post, t.postedAt, true, t.windowKey));
    this.publish(this.list);
    this.tellSeen(unread);
  }

  public clearFinished(): void {
    this.tellSeen(this.remove(t => !NotificationCenter.isInProgress(t)));
  }

  public dismiss(id: string, sequence: number | null = null): void {
    this.tellSeen(this.remove(t => t.id === id && NotificationCenter.isPost(t, sequence)));
  }

  public dismissOwnedBy(moduleId: string): void {
    this.remove(t => t.post.kind.owner === moduleId);
  }

  private remove(isRemoved: (notification: Notification) => boolean): readonly Notification[] {
    const removed = this.entries.filter(t => isRemoved(t));
    if (removed.length === 0)
      return removed;
    this.entries = this.entries.filter(t => !removed.includes(t));
    this.publish(this.list);
    return removed;
  }

  private tellSeen(notifications: readonly Notification[]): void {
    for (const notification of notifications)
      for (const listener of this.seenListeners)
        listener(notification);
  }

  private static trim(entries: readonly Notification[]): readonly Notification[] {
    const excess = entries.length - Resources.notificationLimit;
    if (excess <= 0)
      return entries;
    const dropped = new Set(entries.filter(t => !NotificationCenter.isInProgress(t)).slice(-excess).map(t => t.id));
    return entries.filter(t => !dropped.has(t.id));
  }

  private static isPost(notification: Notification, sequence: number | null): boolean {
    return Object.isNull(sequence) || notification.sequence === sequence;
  }

  private static isInProgress(notification: Notification): boolean {
    const progress = notification.post.progress;
    return progress === NotificationPost.indeterminate || (Object.isNumber(progress) && progress < 1);
  }
}
