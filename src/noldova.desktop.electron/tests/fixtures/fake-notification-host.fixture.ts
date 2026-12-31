/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { NotificationConstructorOptions } from "electron";

import type { INotificationHost, ISystemNotification } from "@noldova/desktop.electron";

import { ListenerRegistry } from "./listener-registry.fixture.js";

export class FakeSystemNotification implements ISystemNotification {
  private readonly listeners: ListenerRegistry = new ListenerRegistry();

  private readonly refusal: string | null;

  public readonly options: NotificationConstructorOptions;
  public isShown: boolean = false;
  public isClosed: boolean = false;

  public constructor(options: NotificationConstructorOptions, refusal: string | null) {
    this.options = options;
    this.refusal = refusal;
  }

  public get title(): string {
    return this.options.title ?? String.empty;
  }

  public show(): void {
    if (!Object.isNull(this.refusal)) {
      this.fail(this.refusal);
      return;
    }
    this.isShown = true;
    this.listeners.emit("show");
  }

  public close(): void {
    this.isClosed = true;
    this.listeners.emit("close");
  }

  public on(event: string, listener: (...values: never[]) => unknown): this {
    this.listeners.add(event, listener);
    return this;
  }

  public dismiss(): void {
    this.listeners.emit("close");
  }

  public click(): void {
    this.listeners.emit("click");
  }

  public fail(error: string): void {
    this.listeners.emit("failed", {}, error);
  }
}

export class FakeNotificationHost implements INotificationHost {
  public readStatusAsync?: () => Promise<number>;
  public openSettingsAsync?: () => Promise<void>;
  public readonly created: FakeSystemNotification[] = [];
  public isSupportedNow: boolean = true;
  public supportChecks: number = 0;
  public refusal: string | null = null;

  public get open(): FakeSystemNotification[] {
    return this.created.filter(t => t.isShown && !t.isClosed);
  }

  public isSupported(): boolean {
    this.supportChecks++;
    return this.isSupportedNow;
  }

  public create(options: NotificationConstructorOptions): FakeSystemNotification {
    const notification = new FakeSystemNotification(options, this.refusal);
    this.created.push(notification);
    return notification;
  }
}
