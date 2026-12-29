/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { LiveAnnouncer } from "@angular/cdk/a11y";
import { DOCUMENT } from "@angular/common";
import { DestroyRef, Injectable, type Signal, type WritableSignal, computed, effect, inject, signal, untracked } from "@angular/core";

import "@noldova/context.core";
import { type Notification, NotificationPost, NotificationSeverity, type NotificationState } from "@noldova/desktop.protocol";

import { Resources } from "../../resources.js";
import { MomentaryNotificationService } from "./momentary-notification.service.js";
import { NotificationService } from "./notification.service.js";

@Injectable({ providedIn: "root" })
export class ToastService {
  private readonly notifications: NotificationService = inject(NotificationService);
  private readonly momentary: MomentaryNotificationService = inject(MomentaryNotificationService);
  private readonly document: Document = inject(DOCUMENT);
  private readonly announcer: LiveAnnouncer = inject(LiveAnnouncer);
  private readonly visibleIds: WritableSignal<readonly string[]> = signal([]);
  private readonly lastByKind: Map<string, number> = new Map();
  private readonly timers: Map<string, { handle: ReturnType<typeof setTimeout> | null; remaining: number; startedAt: number }> = new Map();
  private readonly held: Set<string> = new Set();
  private queue: string[] = [];
  private shown: Notification[] = [];
  private firstRead: NotificationState | null = null;
  private highestSequence: number = 0;
  private highestMomentary: number = 0;

  public readonly toasts: Signal<readonly Notification[]> = computed(() => {
    const notifications = [...this.notifications.state().notifications, ...this.momentary.notifications()];
    return this.visibleIds().flatMap(t => notifications.filter(u => u.id === t));
  });

  public constructor() {
    effect(() => {
      const state = this.notifications.state();
      const firstRead = this.notifications.firstRead();
      const momentary = this.momentary.notifications();
      if (!Object.isNull(firstRead))
        untracked(() => this.follow(state, firstRead, momentary));
    });
    inject(DestroyRef).onDestroy(() => {
      for (const timer of this.timers.values())
        ToastService.clear(timer.handle);
    });
  }

  public close(id: string): void {
    if (this.momentary.notifications().some(t => t.id === id && t.sequence > this.highestMomentary))
      return;
    this.remove(id);
    this.announce();
  }

  public pause(id: string): void {
    this.held.add(id);
    const timer = this.timers.get(id);
    if (Object.isUndefined(timer) || Object.isNull(timer.handle))
      return;
    ToastService.clear(timer.handle);
    this.timers.set(id, { handle: null, remaining: Math.max(0, timer.remaining - (Date.now() - timer.startedAt)), startedAt: Date.now() });
  }

  public resume(id: string): void {
    this.held.delete(id);
    const timer = this.timers.get(id);
    if (Object.isUndefined(timer) || !Object.isNull(timer.handle))
      return;
    this.startTimer(id, timer.remaining);
  }

  private remove(id: string): void {
    this.queue = this.queue.filter(t => t !== id);
    if (!this.visibleIds().includes(id))
      return;
    this.hide(id);
    let next = this.queue.shift();
    while (!Object.isUndefined(next) && !this.show(next))
      next = this.queue.shift();
  }

  private hide(id: string): void {
    this.stopTimer(id);
    this.held.delete(id);
    this.visibleIds.update(t => t.filter(u => u !== id));
    this.momentary.remove(id, this.highestMomentary);
  }

  private follow(state: NotificationState, firstRead: NotificationState, momentary: readonly Notification[]): void {
    const notifications = [...state.notifications, ...momentary];
    if (firstRead !== this.firstRead) {
      this.firstRead = firstRead;
      this.highestSequence = firstRead.sequence;
    }
    const highest = this.highestSequence;
    this.highestSequence = Math.max(highest, ...state.notifications.map(t => t.sequence));
    const recentMomentary = momentary.filter(t => t.sequence > this.highestMomentary);
    const recent = [...state.notifications.filter(t => t.sequence > highest), ...recentMomentary];
    for (const id of [...this.visibleIds(), ...this.queue])
      if (!notifications.some(t => t.id === id))
        this.remove(id);
    for (const notification of [...state.notifications].reverse())
      if (notification.sequence > highest)
        this.offer(notification, state);
    for (const notification of recentMomentary) {
      this.highestMomentary = notification.sequence;
      this.showMomentary(notification, state);
    }
    for (const notification of notifications.filter(t => this.visibleIds().includes(t.id)))
      if (!momentary.includes(notification) && !ToastService.closesByItself(notification))
        this.stopTimer(notification.id);
      else if (recent.includes(notification) || !this.timers.has(notification.id))
        this.startTimer(notification.id, Resources.toastDuration);
    this.announce();
  }

  private offer(notification: Notification, state: NotificationState): void {
    if (ToastService.isSilent(notification, state) || !this.document.hasFocus() || this.visibleIds().includes(notification.id) || this.queue.includes(notification.id))
      return;
    const now = Date.now();
    const last = this.lastByKind.get(notification.post.kind.text);
    if (!Object.isUndefined(last) && now - last < Resources.toastKindInterval)
      return;
    this.lastByKind.set(notification.post.kind.text, now);
    if (this.visibleIds().length < Resources.toastLimit)
      this.show(notification.id);
    else
      this.queue.push(notification.id);
  }

  private showMomentary(notification: Notification, state: NotificationState): void {
    if (ToastService.isSilent(notification, state)) {
      this.remove(notification.id);
      this.momentary.remove(notification.id, notification.sequence);
      return;
    }
    this.shown.push(notification);
    const visible = this.visibleIds();
    if (visible.includes(notification.id))
      return;
    const oldest = visible.length < Resources.toastLimit ? undefined : visible.find(t => !this.held.has(t));
    if (!Object.isUndefined(oldest))
      this.hide(oldest);
    this.visibleIds.update(t => [...t, notification.id]);
  }

  private show(id: string): boolean {
    const state = this.notifications.state();
    const notification = state.notifications.find(t => t.id === id);
    if (Object.isUndefined(notification) || ToastService.isSilent(notification, state))
      return false;
    this.visibleIds.update(t => [...t, id]);
    this.shown.push(notification);
    if (ToastService.closesByItself(notification))
      this.startTimer(id, Resources.toastDuration);
    return true;
  }

  private announce(): void {
    const shown = this.shown;
    this.shown = [];
    if (shown.length === 0)
      return;
    const text = shown.map(t => Object.isNull(t.post.text) ? t.post.title : Resources.formatAnnouncement(t.post.title, t.post.text)).join(Resources.announcementSeparator);
    void this.announcer.announce(text, shown.some(t => t.post.severity === NotificationSeverity.Error) ? Resources.assertiveAnnouncement : Resources.politeAnnouncement);
  }

  private startTimer(id: string, milliseconds: number): void {
    this.stopTimer(id);
    const handle = this.held.has(id) ? null : setTimeout(() => this.close(id), milliseconds);
    this.timers.set(id, { handle, remaining: milliseconds, startedAt: Date.now() });
  }

  private stopTimer(id: string): void {
    ToastService.clear(this.timers.get(id)?.handle ?? null);
    this.timers.delete(id);
  }

  private static isSilent(notification: Notification, state: NotificationState): boolean {
    return state.isDoNotDisturb || state.mutedModules.includes(notification.post.kind.owner) || notification.isRead;
  }

  private static closesByItself(notification: Notification): boolean {
    const progress = notification.post.progress;
    const isInProgress = progress === NotificationPost.indeterminate || (Object.isNumber(progress) && progress < 1);
    return !isInProgress && (notification.post.severity === NotificationSeverity.Info || notification.post.severity === NotificationSeverity.Success);
  }

  private static clear(handle: ReturnType<typeof setTimeout> | null): void {
    if (!Object.isNull(handle))
      clearTimeout(handle);
  }
}
