/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Writable } from "node:stream";

import "@noldova/context.core";
import type { JsonValue } from "@noldova/context.json";
import {
  WebViewAction, type WebViewAnswered, WebViewBlockedPorts, WebViewCommand, type WebViewCutAddress, type WebViewDocument, WebViewEvent, WebViewEventKind, type WebViewEvents, WebViewFailure, WebViewFailureKind, WebViewInfo, type WebViewInjection, WebViewPane,
  type WebViewPrivacy, type WebViewRequest, WebViewVerdict
} from "@noldova/desktop.protocol";

import { WebViewFailureException } from "../../exceptions/web-view-failure.exception.js";
import type { IPortBlocker } from "../../interfaces/i-port-blocker.js";
import type { IWebViewFilter } from "../../interfaces/i-web-view-filter.js";
import type { EventChannel } from "../../models/event-channel.js";
import { PortWait } from "../../models/port-wait.js";
import { Registration } from "../../models/registration.js";
import { WebViewCall } from "../../models/web-view-call.js";
import { WebViewModule } from "../../models/web-view-module.js";
import { WebViewTarget } from "../../models/web-view-target.js";
import { Resources } from "../../resources.js";
import { ModuleWebViewFilter } from "./module-web-view-filter.js";

export class WebViewCenter implements IPortBlocker {
  private readonly diagnostics: Writable;
  private readonly channel: EventChannel | null;
  private readonly portsChannel: EventChannel | null;
  private readonly listTimeout: number;
  private readonly ports: Set<number> = new Set();
  private readonly calls: Map<number, WebViewCall> = new Map();
  private readonly modules: Map<string, WebViewModule> = new Map();
  private target: WebViewTarget | null = null;
  private nextCall: number = 1;
  private portsSerial: number = 0;
  private portWaits: readonly PortWait[] = [];

  public constructor(diagnostics: Writable, channel: EventChannel | null = null, portsChannel: EventChannel | null = null,
    listTimeout: number = Resources.webViewListTimeoutMilliseconds) {
    this.diagnostics = diagnostics;
    this.channel = channel;
    this.portsChannel = portsChannel;
    this.listTimeout = listTimeout;
  }

  public attach(moduleId: string): Registration {
    const entry = new WebViewModule();
    this.modules.set(moduleId, entry);
    if (!Object.isNull(this.target))
      this.refresh(moduleId);
    return new Registration(() => {
      if (this.modules.get(moduleId) === entry)
        this.modules.delete(moduleId);
    });
  }

  public list(moduleId: string): readonly WebViewInfo[] {
    return [...this.modules.get(moduleId)?.views.values() ?? []];
  }

  public listen(moduleId: string, listener: (event: WebViewEvent) => void): () => void {
    const listeners = this.modules.get(moduleId)?.listeners ?? new Set<(event: WebViewEvent) => void>();
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  public filter(moduleId: string, filter: IWebViewFilter): () => void {
    const entry = this.modules.get(moduleId);
    if (Object.isUndefined(entry))
      return () => undefined;
    const added = new ModuleWebViewFilter(moduleId, filter, this.diagnostics, Resources.webViewFilterTimeoutMilliseconds, Resources.webViewInjectTimeoutMilliseconds);
    entry.filter = added;
    return () => {
      if (entry.filter === added)
        entry.filter = null;
    };
  }

  public async setPrivacyAsync(moduleId: string, profileKey: string, privacy: WebViewPrivacy): Promise<void> {
    const command = this.createCommand(moduleId, WebViewAction.SetPrivacy, null, { [Resources.webViewProfileKeyField]: profileKey, [Resources.webViewPrivacyField]: privacy.toJson() });
    this.modules.get(moduleId)?.privacies.set(profileKey, privacy);
    if (!Object.isNull(this.target))
      await this.sendAsync(this.target, command);
  }

  public async judgeAsync(connection: number, request: WebViewRequest): Promise<WebViewVerdict | WebViewCutAddress> {
    return await this.filterOf(connection, request.viewId)?.judgeAsync(request) ?? WebViewVerdict.Allow;
  }

  public async injectAsync(connection: number, document: WebViewDocument): Promise<WebViewInjection | null> {
    return await this.filterOf(connection, document.viewId)?.injectAsync(document) ?? null;
  }

  public async commandAsync(moduleId: string, action: WebViewAction, view: string | null = null, value: JsonValue = null): Promise<JsonValue> {
    const target = this.target;
    if (Object.isNull(target))
      throw new WebViewFailureException(new WebViewFailure(WebViewFailureKind.Unavailable));
    return this.sendAsync(target, this.createCommand(moduleId, action, view, value));
  }

  public answer(connection: number, answered: WebViewAnswered): void {
    const call = this.calls.get(answered.call);
    if (Object.isUndefined(call) || call.connection !== connection)
      return;
    this.calls.delete(answered.call);
    if (Object.isNull(answered.failure))
      call.wait.resolve(answered.value);
    else
      call.wait.reject(new WebViewFailureException(answered.failure));
  }

  public blockPort(port: number): number {
    this.ports.add(port);
    return this.publishPorts();
  }

  public async waitForPortsAsync(serial: number, signal: AbortSignal): Promise<void> {
    signal.throwIfAborted();
    if (Object.isNull(this.target) || Object.isNull(this.portsChannel))
      return;
    const entry = new PortWait(serial);
    this.portWaits = [...this.portWaits, entry];
    const abort = (): void => {
      this.portWaits = this.portWaits.filter(t => t !== entry);
      entry.wait.reject(signal.reason);
    };
    signal.addEventListener(Resources.abortEvent, abort, { once: true });
    try {
      await entry.wait.promise;
    }
    finally {
      signal.removeEventListener(Resources.abortEvent, abort);
    }
  }

  public unblockPort(port: number): void {
    if (this.ports.delete(port))
      this.publishPorts();
  }

  public readPorts(connection: number): WebViewBlockedPorts | null {
    return connection === this.target?.connection ? new WebViewBlockedPorts(this.portsSerial, [...this.ports]) : null;
  }

  public answerPorts(connection: number, blocked: WebViewBlockedPorts): void {
    if (connection === this.target?.connection)
      this.settlePorts(t => t <= blocked.serial);
  }

  public receive(connection: number, events: WebViewEvents): void {
    if (connection !== this.target?.connection)
      return;
    for (const event of events.events)
      this.deliver(event);
  }

  public check(connection: number | null): void {
    const channel = this.channel;
    const target = Object.isNull(connection) || Object.isNull(channel) ? null : new WebViewTarget(connection, channel);
    if (target?.connection === this.target?.connection)
      return;
    this.drop();
    this.target = target;
    if (Object.isNull(target)) {
      this.settlePorts(() => true);
      return;
    }
    for (const [moduleId, entry] of [...this.modules]) {
      this.restorePrivacy(moduleId, entry);
      this.refresh(moduleId);
    }
  }

  private createCommand(moduleId: string, action: WebViewAction, view: string | null, value: JsonValue): WebViewCommand {
    const command = new WebViewCommand(this.nextCall, moduleId, action, view, value);
    this.nextCall += 1;
    return command;
  }

  private sendAsync(target: WebViewTarget, command: WebViewCommand): Promise<JsonValue> {
    const wait = Promise.withResolvers<JsonValue>();
    this.calls.set(command.call, new WebViewCall(target.connection, wait));
    target.channel.publishTo(target.connection, null, command.toJson());
    return wait.promise;
  }

  private restorePrivacy(moduleId: string, entry: WebViewModule): void {
    for (const [profileKey, privacy] of entry.privacies)
      this.setPrivacyAsync(moduleId, profileKey, privacy)
        .catch((error: unknown) => this.diagnostics.write(Resources.formatWebViewPrivacyNotRestored(moduleId, profileKey, String(error))));
  }

  private filterOf(connection: number, view: string): ModuleWebViewFilter | null {
    const owner = connection === this.target?.connection ? [...this.modules.values()].find(t => t.views.has(view)) : undefined;
    return owner?.filter ?? null;
  }

  private publishPorts(): number {
    this.portsSerial += 1;
    if (!Object.isNull(this.target) && !Object.isNull(this.portsChannel))
      this.portsChannel.publishTo(this.target.connection, null, new WebViewBlockedPorts(this.portsSerial, [...this.ports]).toJson());
    return this.portsSerial;
  }

  private settlePorts(isCovered: (serial: number) => boolean): void {
    const settled = this.portWaits.filter(t => isCovered(t.serial));
    this.portWaits = this.portWaits.filter(t => !isCovered(t.serial));
    for (const entry of settled)
      entry.wait.resolve();
  }

  private drop(): void {
    const calls = [...this.calls.values()];
    this.calls.clear();
    for (const call of calls)
      call.wait.reject(new WebViewFailureException(new WebViewFailure(WebViewFailureKind.Unavailable)));
    for (const [moduleId, entry] of [...this.modules]) {
      for (const id of [...entry.views.keys()])
        this.deliver(new WebViewEvent(moduleId, id, WebViewEventKind.Closed));
      for (const id of [...entry.downloading])
        this.deliver(new WebViewEvent(moduleId, id, WebViewEventKind.DownloadsRunning, { [Resources.webViewRunningField]: 0 }));
    }
  }

  private refresh(moduleId: string): void {
    const call = this.nextCall;
    const listed = this.commandAsync(moduleId, WebViewAction.List);
    const expiry = Promise.withResolvers<never>();
    const timer = setTimeout(() => {
      this.calls.delete(call);
      expiry.reject(new WebViewFailureException(new WebViewFailure(WebViewFailureKind.TimedOut)));
    }, this.listTimeout).unref();
    Promise.race([listed, expiry.promise])
      .finally(() => clearTimeout(timer))
      .then(value => {
        for (const info of (Array.isArray(value) ? value : []).map(t => WebViewInfo.fromJson(t)))
          if (info.module === moduleId && this.modules.get(moduleId)?.views.has(info.id) === false)
            this.deliver(new WebViewEvent(moduleId, info.id, WebViewEventKind.Opened, {
              [Resources.webViewPaneField]: info.pane.toJson(), [Resources.webViewProfileKeyField]: info.profileKey
            }));
      })
      .catch((error: unknown) => this.diagnostics.write(Resources.formatWebViewsNotListed(moduleId, String(error))));
  }

  private deliver(event: WebViewEvent): void {
    const entry = this.modules.get(event.module);
    if (Object.isUndefined(entry))
      return;
    if (event.kind === WebViewEventKind.Opened)
      entry.views.set(event.view, new WebViewInfo(
        event.view, event.module, WebViewPane.fromJson(event.details[Resources.webViewPaneField]), String(event.details[Resources.webViewProfileKeyField])));
    if (event.kind === WebViewEventKind.Closed)
      entry.views.delete(event.view);
    if (event.kind === WebViewEventKind.DownloadsRunning)
      WebViewCenter.noteDownloads(entry, event);
    for (const listener of [...entry.listeners])
      try {
        listener(event);
      }
      catch (error) {
        this.diagnostics.write(Resources.formatWebViewEventNotHeard(event.module, String(error)));
      }
  }

  private static noteDownloads(entry: WebViewModule, event: WebViewEvent): void {
    if (event.details[Resources.webViewRunningField] === 0)
      entry.downloading.delete(event.view);
    else
      entry.downloading.add(event.view);
  }
}
