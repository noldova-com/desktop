/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Writable } from "node:stream";
import { inspect } from "node:util";

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";
import type { JsonValue } from "@noldova/context.json";
import { type Event, type Failure, FailureCode, type QualifiedName, type Response } from "@noldova/desktop.protocol";

import { PseudoTerminalStopOutcome } from "../../enums/pseudo-terminal-stop-outcome.js";
import { CallUnansweredException } from "../../exceptions/call-unanswered.exception.js";
import { ConnectionClosedException } from "../../exceptions/connection-closed.exception.js";
import { MethodFailureException } from "../../exceptions/method-failure.exception.js";
import { PseudoTerminalHostChangedException } from "../../exceptions/pseudo-terminal-host-changed.exception.js";
import { PseudoTerminalKeyTakenException } from "../../exceptions/pseudo-terminal-key-taken.exception.js";
import { PseudoTerminalNotFoundException } from "../../exceptions/pseudo-terminal-not-found.exception.js";
import { TerminalHostUnreachableException } from "../../exceptions/terminal-host-unreachable.exception.js";
import type { IRuntimeClientListener } from "../../interfaces/i-runtime-client-listener.js";
import type { IPseudoTerminalExit } from "../../interfaces/i-pseudo-terminal-exit.js";
import type { ITerminalHostConnector } from "../../interfaces/i-terminal-host-connector.js";
import { HeldTerminalAttach } from "../../models/held-terminal-attach.js";
import { HeldTerminalAttachment } from "../../models/held-terminal-attachment.js";
import { HeldTerminalExit } from "../../models/held-terminal-exit.js";
import { HeldTerminalHost } from "../../models/held-terminal-host.js";
import { HeldTerminalList } from "../../models/held-terminal-list.js";
import { HeldTerminalMethods } from "../../models/held-terminal-methods.js";
import { HeldTerminalName } from "../../models/held-terminal-name.js";
import { HeldTerminalOutput } from "../../models/held-terminal-output.js";
import { HeldTerminalRecord } from "../../models/held-terminal-record.js";
import { HeldTerminalStarted } from "../../models/held-terminal-started.js";
import { HeldTerminalTarget } from "../../models/held-terminal-target.js";
import type { HeldTerminalStart } from "../../models/held-terminal-start.js";
import { Resources } from "../../resources.js";
import type { RuntimeClient } from "../client/runtime-client.js";
import { RemoteTerminalHandle } from "./remote-terminal-handle.js";

export class HeldTerminalLink implements IRuntimeClientListener {
  private readonly connector: ITerminalHostConnector;
  private readonly diagnostics: Writable;
  private readonly handles: Map<string, RemoteTerminalHandle> = new Map();
  private readonly attaching: Set<RemoteTerminalHandle> = new Set();
  private client: Promise<RuntimeClient | null> | null = null;
  private disconnected: PromiseWithResolvers<void> = Promise.withResolvers<void>();
  private isEnding: boolean = false;

  public constructor(connector: ITerminalHostConnector, diagnostics: Writable) {
    this.connector = connector;
    this.diagnostics = diagnostics;
  }

  public async startAsync(start: HeldTerminalStart, checkStart?: () => void): Promise<RemoteTerminalHandle> {
    const name = start.name;
    if (this.listHandles(name).length > 0)
      throw new PseudoTerminalKeyTakenException(name.key);
    const handle = new RemoteTerminalHandle(name, (t, u) => this.post(t, u));
    this.handles.set(HeldTerminalLink.formatKey(name), handle);
    try {
      const started = HeldTerminalStarted.fromJson(await this.callAsync(HeldTerminalMethods.start, start.toJson(), name, true, checkStart));
      handle.open(started.processId, 0, started.hostId);
      return handle;
    }
    catch (error) {
      this.release(handle);
      throw error;
    }
  }

  public async listAsync(moduleId: string): Promise<HeldTerminalRecord[]> {
    const records = await this.callAsync(HeldTerminalMethods.list, { [Resources.moduleField]: moduleId }, null, false);
    if (Object.isNull(records) && await this.mayOthersRunAsync())
      throw new TerminalHostUnreachableException();
    return Array.isArray(records) ? records.map(t => HeldTerminalRecord.fromJson(t)) : [];
  }

  public async readHeldAsync(moduleId: string): Promise<HeldTerminalList | null> {
    const list = await this.callAsync(HeldTerminalMethods.held, { [Resources.moduleField]: moduleId }, null, false);
    return Object.isNull(list) ? null : HeldTerminalList.fromJson(list);
  }

  public async mayOthersRunAsync(): Promise<boolean> {
    try {
      return await this.connector.hasOtherHostsAsync?.() ?? true;
    }
    catch (error) {
      this.diagnostics.write(Resources.formatPlaceNotRead(String(error)));
      return true;
    }
  }

  public async readHostAsync(): Promise<HeldTerminalHost | null> {
    const host = await this.callAsync(HeldTerminalMethods.host, null, null, false);
    return Object.isNull(host) ? null : HeldTerminalHost.fromJson(host);
  }

  public async listModulesAsync(): Promise<string[]> {
    const modules = await this.callAsync(HeldTerminalMethods.modules, null, null, false);
    return Array.isArray(modules) ? modules.filter(t => Object.isString(t)) : [];
  }

  public async attachAsync(name: HeldTerminalName, hostId: string | null = null): Promise<HeldTerminalAttach> {
    const key = HeldTerminalLink.formatKey(name);
    const handle = new RemoteTerminalHandle(name, (t, u) => this.post(t, u));
    this.attaching.add(handle);
    let attachment: HeldTerminalAttachment;
    try {
      attachment = HeldTerminalAttachment.fromJson(await this.callAsync(HeldTerminalMethods.attach, new HeldTerminalTarget(name, hostId).toJson(), name, false,
        undefined, hostId));
    }
    catch (error) {
      handle.end({ exitCode: undefined });
      this.attaching.delete(handle);
      if (HeldTerminalLink.isGone(error))
        this.end(this.handles.get(key), { exitCode: undefined });
      throw error;
    }
    this.handles.get(key)?.detach();
    this.attaching.delete(handle);
    if (handle.isOpen)
      this.handles.set(key, handle);
    else
      this.handles.delete(key);
    handle.open(attachment.record.processId, attachment.sequence, attachment.hostId);
    if (!Object.isNull(attachment.record.exit))
      handle.end(attachment.record.exit);
    return new HeldTerminalAttach(handle, attachment);
  }

  public async forgetAsync(name: HeldTerminalName, hostId: string | null = null): Promise<PseudoTerminalStopOutcome> {
    const outcome = await this.callAsync(HeldTerminalMethods.forget, new HeldTerminalTarget(name, hostId).toJson(), name, false, undefined, hostId);
    return Object.values(PseudoTerminalStopOutcome).find(t => t === outcome) ?? PseudoTerminalStopOutcome.MayStillRun;
  }

  public async endAllAsync(): Promise<void> {
    const client = await this.findClientAsync(false);
    if (Object.isNull(client))
      return;
    const disconnected = this.disconnected.promise;
    this.isEnding = true;
    await client.callAsync(HeldTerminalMethods.end, null);
    await disconnected;
  }

  public readHostProcessIdAsync(): Promise<number | null> {
    return this.connector.readProcessIdAsync();
  }

  public async closeAsync(): Promise<void> {
    const client = this.client;
    this.client = null;
    for (const handle of [...this.handles.values(), ...this.attaching])
      handle.detach();
    this.handles.clear();
    if (!Object.isNull(client))
      (await client.catch(() => null))?.close();
  }

  public onEvent(event: Event): void {
    if (event.name.text === HeldTerminalMethods.output.text) {
      const output = HeldTerminalOutput.fromJson(event.payload);
      for (const handle of this.listHandles(output.name))
        handle.receive(output);
    }
    else if (event.name.text === HeldTerminalMethods.detached.text) {
      for (const handle of this.listHandles(HeldTerminalName.fromJson(event.payload))) {
        handle.detach();
        this.release(handle);
      }
    }
    else if (event.name.text === HeldTerminalMethods.exited.text) {
      const exit = HeldTerminalExit.fromJson(event.payload);
      for (const handle of this.listHandles(exit.name))
        this.end(handle, exit.exit);
    }
  }

  public onDisconnected(failure: Failure | null): void {
    this.client = null;
    this.disconnected.resolve();
    this.disconnected = Promise.withResolvers<void>();
    if (!Object.isNull(failure))
      this.diagnostics.write(Resources.formatTerminalHostLost(failure.message));
    for (const handle of [...this.handles.values(), ...this.attaching])
      handle.end({ exitCode: undefined });
    this.handles.clear();
  }

  private listHandles(name: HeldTerminalName): readonly RemoteTerminalHandle[] {
    const key = HeldTerminalLink.formatKey(name);
    const handle = this.handles.get(key);
    return [...Object.isUndefined(handle) ? [] : [handle], ...[...this.attaching].filter(t => HeldTerminalLink.formatKey(t.name) === key)];
  }

  private end(handle: RemoteTerminalHandle | undefined, exit: IPseudoTerminalExit): void {
    if (Object.isUndefined(handle))
      return;
    handle.end(exit);
    this.release(handle);
  }

  private async describeMissingAsync(key: string, hostId: string | null): Promise<Error> {
    const missing = new PseudoTerminalNotFoundException(key);
    return Object.isNull(hostId) && await this.mayOthersRunAsync() ? new TerminalHostUnreachableException(new ExceptionOptions(missing)) : missing;
  }

  private release(handle: RemoteTerminalHandle): void {
    const key = HeldTerminalLink.formatKey(handle.name);
    if (this.handles.get(key) === handle)
      this.handles.delete(key);
  }

  private post(method: QualifiedName, payload: JsonValue): void {
    void this.callAsync(method, payload, null, false).catch((error: unknown) => {
      this.diagnostics.write(Resources.formatTerminalHostCallFailed(method.text, inspect(error)));
    });
  }

  private async findClientAsync(starts: boolean): Promise<RuntimeClient | null> {
    const pending = this.client ?? this.connect(starts ? this.connector.connectAsync(this) : this.findRunningAsync());
    let client: RuntimeClient | null;
    try {
      client = await pending;
    }
    catch (error) {
      if (!starts)
        throw HeldTerminalLink.unreachable(error);
      if (!(error instanceof TerminalHostUnreachableException))
        throw error;
      client = null;
    }
    return Object.isNull(client) && starts ? this.findClientAsync(true) : client;
  }

  private async findRunningAsync(): Promise<RuntimeClient | null> {
    try {
      return await this.connector.findAsync(this);
    }
    catch (error) {
      throw HeldTerminalLink.unreachable(error);
    }
  }

  private connect(connecting: Promise<RuntimeClient | null>): Promise<RuntimeClient | null> {
    this.client = connecting;
    const forget = (): void => {
      if (this.client === connecting)
        this.client = null;
    };
    void connecting.then(t => {
      if (Object.isNull(t))
        forget();
    }, forget);
    return connecting;
  }

  private async callAsync(method: QualifiedName, payload: JsonValue, name: HeldTerminalName | null, starts: boolean, checkCall?: () => void,
    hostId: string | null = null): Promise<JsonValue> {
    const client = await this.findClientAsync(starts);
    checkCall?.();
    const response = Object.isNull(client) ? null : await this.answerAsync(client, method, payload, starts);
    if (Object.isNull(response)) {
      if (Object.isNull(name))
        return null;
      throw Object.isNull(hostId) ? await this.describeMissingAsync(name.key, hostId) : new PseudoTerminalHostChangedException(name.key);
    }
    const failure = response.failure;
    if (Object.isUndefined(failure))
      return response.payload ?? null;
    if (!Object.isNull(name) && failure.code === FailureCode.Conflict)
      throw Object.isNull(hostId) ? new PseudoTerminalKeyTakenException(name.key) : new PseudoTerminalHostChangedException(name.key);
    if (!Object.isNull(name) && failure.code === FailureCode.NotFound)
      throw await this.describeMissingAsync(name.key, hostId);
    throw new MethodFailureException(failure);
  }

  private async answerAsync(client: RuntimeClient, method: QualifiedName, payload: JsonValue, starts: boolean): Promise<Response | null> {
    try {
      return await client.callAsync(method, payload);
    }
    catch (error) {
      if (this.isEnding && error instanceof ConnectionClosedException)
        return null;
      if (!starts && (error instanceof ConnectionClosedException || error instanceof CallUnansweredException))
        throw HeldTerminalLink.unreachable(error);
      throw error;
    }
  }

  private static isGone(error: unknown): boolean {
    return error instanceof PseudoTerminalNotFoundException || error instanceof TerminalHostUnreachableException && error.cause instanceof PseudoTerminalNotFoundException;
  }

  private static unreachable(error: unknown): TerminalHostUnreachableException {
    return error instanceof TerminalHostUnreachableException ? error : new TerminalHostUnreachableException(new ExceptionOptions(error));
  }

  private static formatKey(name: HeldTerminalName): string {
    return `${name.moduleId}${Resources.hashFieldSeparator}${name.key}`;
  }
}
