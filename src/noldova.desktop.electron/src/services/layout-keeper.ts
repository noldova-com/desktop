/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type JsonObject, JsonReader } from "@noldova/context.json";
import { Failure, FailureCode, Response, ShellMethods, WindowStateKey, WindowStateValue, WindowStateWrite } from "@noldova/desktop.protocol";

import type { IIpcEvent } from "../interfaces/i-ipc-event.js";
import type { ILayoutGiver } from "../interfaces/i-layout-giver.js";
import type { KnownDevice } from "../models/known-device.js";
import { LayoutHandover } from "../models/layout-handover.js";
import type { WindowRegistry } from "../models/window-registry.js";
import { Resources } from "../resources.js";
import type { RuntimeCaller } from "./runtime-caller.js";
import { RuntimeRequests } from "./runtime-requests.js";

export class LayoutKeeper {
  private readonly windows: WindowRegistry;
  private readonly runtime: RuntimeCaller;
  private readonly device: KnownDevice;
  private readonly log: (text: string) => void;
  private readonly written: Map<string, Promise<void>> = new Map();
  private readonly failures: Map<string, string> = new Map();
  private readonly withoutDocuments: Set<string> = new Set();
  private readonly forgotten: Set<string> = new Set();
  private readonly handovers: Map<string, LayoutHandover> = new Map();
  private readonly recalls: Map<string, Promise<void>> = new Map();

  public constructor(windows: WindowRegistry, runtime: RuntimeCaller, device: KnownDevice, log: (text: string) => void) {
    this.windows = windows;
    this.runtime = runtime;
    this.device = device;
    this.log = log;
  }

  public hasNoDocuments(window: string): boolean {
    return this.withoutDocuments.has(window);
  }

  public async readAsync(event: IIpcEvent): Promise<JsonObject> {
    const open = this.windows.findTrusted(event);
    if (Object.isNull(open))
      return RuntimeRequests.fail(FailureCode.Unauthorized, Resources.untrustedRequest);
    const window = open.key;
    const written = this.written.get(window);
    await written;
    const failure = this.failures.get(window);
    if (!Object.isUndefined(failure))
      this.log(Resources.formatLayoutReadAfterFailedWrite(failure));
    this.failures.delete(window);
    const device = await this.device.readAsync();
    if (Object.isNull(device))
      return RuntimeRequests.fail(FailureCode.Unavailable, Resources.deviceNotIdentified);
    const response = await this.runtime.callAsync(ShellMethods.readWindowLayout, new WindowStateKey(device, window).toJson());
    if (response.hasFailed)
      return response.toJson();
    const value = await this.settleAsync(window, WindowStateValue.fromJson(response.payload).value);
    if (this.written.get(window) === written)
      this.noteDocuments(window, value);
    return { [Resources.payloadField]: value };
  }

  public writeAsync(event: IIpcEvent, layout: unknown): Promise<JsonObject> {
    const open = this.windows.findTrusted(event);
    if (Object.isNull(open))
      return Promise.resolve(RuntimeRequests.fail(FailureCode.Unauthorized, Resources.untrustedRequest));
    const value = LayoutKeeper.readLayout(layout);
    if (Object.isUndefined(value))
      return Promise.resolve(RuntimeRequests.fail(FailureCode.InvalidMessage, Resources.layoutNotObject));
    return this.write(open.key, value);
  }

  public writeByDecisionAsync(event: IIpcEvent, decision: Promise<boolean>, taken: unknown, refused: unknown): Promise<JsonObject> {
    const open = this.windows.findTrusted(event);
    if (Object.isNull(open))
      return Promise.resolve(RuntimeRequests.fail(FailureCode.Unauthorized, Resources.untrustedRequest));
    const [ifTaken, ifRefused] = [LayoutKeeper.readLayout(taken), LayoutKeeper.readLayout(refused)];
    if (Object.isUndefined(ifTaken) || Object.isUndefined(ifRefused))
      return Promise.resolve(RuntimeRequests.fail(FailureCode.InvalidMessage, Resources.layoutNotObject));
    return this.decide(open.key, decision, ifTaken, ifRefused);
  }

  public leaveAsync(window: string, decision: Promise<boolean>, rest: JsonObject): Promise<JsonObject> {
    return this.decide(window, decision, rest, null);
  }

  public async seedAsync(window: string, layout: JsonObject, giver: ILayoutGiver): Promise<boolean> {
    const given = this.afterWrites(giver.window);
    let handover: LayoutHandover | null = null;
    let previous: JsonObject | null = null;
    this.noteDocuments(window, layout);
    const seeding = this.queue(window, async () => {
      await given;
      const [before, own] = await Promise.all([this.readStoredAsync(giver.window), this.readStoredAsync(window)]);
      if (Object.isUndefined(before) || Object.isUndefined(own) || this.handovers.get(giver.window)?.isOpenAt(before) === true)
        return RuntimeRequests.fail(FailureCode.Unavailable, Resources.layoutNotHandedOver);
      previous = own;
      handover = LayoutHandover.create(giver.window, window, before, giver.rest);
      this.handovers.set(giver.window, handover);
      return await this.keepAsync(window, layout);
    });
    void this.queue(window, async () => {
      if (await giver.decision || Object.isNull(handover))
        return { [Resources.payloadField]: null };
      if (this.handovers.get(giver.window) === handover)
        this.handovers.delete(giver.window);
      return Object.isNull(previous) || this.forgotten.has(window) ? { [Resources.payloadField]: null } : await this.keepAsync(window, previous);
    });
    return Object.hasOwn(await seeding, Resources.payloadField);
  }

  private async settleAsync(window: string, stored: JsonObject | null): Promise<JsonObject | null> {
    this.recall(window, stored);
    await Promise.all(this.windows.all.map(t => this.recallAsync(t.key)));
    const handover = this.handovers.get(window);
    if (Object.isUndefined(handover))
      return LayoutHandover.without(stored);
    if (!handover.isOpenAt(stored)) {
      this.handovers.delete(window);
      return LayoutHandover.without(stored);
    }
    await this.write(window, handover.rest);
    return handover.rest;
  }

  private recall(window: string, stored: JsonObject | null): void {
    if (this.recalls.has(window))
      return;
    this.recalls.set(window, Promise.resolve());
    this.recallFrom(window, stored);
  }

  private recallAsync(window: string): Promise<void> {
    const recalling = this.recalls.get(window) ?? this.readStoredAsync(window).then(t => {
      if (Object.isUndefined(t))
        this.recalls.delete(window);
      else
        this.recallFrom(window, t);
    });
    this.recalls.set(window, recalling);
    return recalling;
  }

  private recallFrom(window: string, stored: JsonObject | null): void {
    for (const handover of LayoutHandover.readFrom(window, stored).filter(t => !this.handovers.has(t.giver)))
      this.handovers.set(handover.giver, handover);
  }

  private async readStoredAsync(window: string): Promise<JsonObject | null | undefined> {
    const device = await this.device.readAsync();
    if (Object.isNull(device))
      return undefined;
    const response = await this.runtime.callAsync(ShellMethods.readWindowLayout, new WindowStateKey(device, window).toJson());
    return response.hasFailed ? undefined : WindowStateValue.fromJson(response.payload).value;
  }

  private write(window: string, value: JsonObject): Promise<JsonObject> {
    this.noteDocuments(window, value);
    return this.queue(window, () => this.keepAsync(window, value));
  }

  private decide(window: string, decision: Promise<boolean>, taken: JsonObject, refused: JsonObject | null): Promise<JsonObject> {
    return this.queue(window, async () => {
      const value = await decision ? taken : refused;
      return Object.isNull(value) || this.forgotten.has(window) ? { [Resources.payloadField]: null } : await this.keepAsync(window, value);
    });
  }

  private queue(window: string, keepAsync: () => Promise<JsonObject>): Promise<JsonObject> {
    const write = this.afterWrites(window).then(keepAsync);
    this.written.set(window, write.then(() => undefined, (error: unknown) => {
      this.failures.set(window, String(error));
    }));
    return write;
  }

  public forgetAsync(window: string): Promise<void> {
    this.withoutDocuments.delete(window);
    this.forgotten.add(window);
    this.handovers.delete(window);
    const forget = this.afterWrites(window).then(() => this.forgetNowAsync(window));
    this.written.set(window, forget);
    return forget;
  }

  private noteDocuments(window: string, layout: JsonObject | null): void {
    if (Object.isNull(layout) || LayoutKeeper.isWithoutDocuments(layout))
      this.withoutDocuments.add(window);
    else
      this.withoutDocuments.delete(window);
  }

  private afterWrites(window: string): Promise<void> {
    return this.written.get(window) ?? Promise.resolve();
  }

  private async forgetNowAsync(window: string): Promise<void> {
    this.failures.delete(window);
    const device = await this.device.readAsync();
    const failure = Object.isNull(device) ? Resources.deviceNotIdentified
      : (await this.runtime.callAsync(ShellMethods.forgetWindowState, new WindowStateKey(device, window).toJson())).failure?.message;
    if (!Object.isUndefined(failure))
      this.log(Resources.formatWindowStateNotForgotten(failure));
  }

  private async keepAsync(window: string, value: JsonObject): Promise<JsonObject> {
    const device = await this.device.readAsync();
    const handovers = [...this.handovers.values()].filter(t => t.taker === window).map(t => t.toJson());
    const kept = handovers.length === 0 ? value : { ...value, [Resources.handoversField]: handovers };
    const response = Object.isNull(device) ? Response.failure(null, new Failure(FailureCode.Unavailable, Resources.deviceNotIdentified))
      : await this.runtime.callAsync(ShellMethods.writeWindowLayout, new WindowStateWrite(new WindowStateKey(device, window), kept).toJson(), undefined, undefined, undefined,
        Resources.layoutWriteTimeout);
    const failure = response.failure?.message;
    if (Object.isUndefined(failure)) {
      this.failures.delete(window);
      this.handovers.delete(window);
    }
    else
      this.failures.set(window, failure);
    return response.hasFailed ? response.toJson() : { [Resources.payloadField]: null };
  }

  private static isWithoutDocuments(layout: JsonObject): boolean {
    return Object.isPlainObject(layout[Resources.layoutMiddleField]) && ![layout[Resources.layoutMiddleField], layout[Resources.layoutDocksField]].some(t => LayoutKeeper.hasDocument(t));
  }

  private static hasDocument(value: unknown): boolean {
    return (Object.isPlainObject(value) || Array.isArray(value)) && (Object.hasOwn(value, Resources.layoutDocumentField) || Object.values(value).some(t => LayoutKeeper.hasDocument(t)));
  }

  private static readLayout(layout: unknown): JsonObject | undefined {
    try {
      return JsonReader.fromValue(layout).toJson();
    }
    catch {
      return undefined;
    }
  }
}
