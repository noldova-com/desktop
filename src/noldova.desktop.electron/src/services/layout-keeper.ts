/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type JsonObject, JsonReader } from "@noldova/context.json";
import { Failure, FailureCode, Response, ShellMethods, WindowStateKey, WindowStateValue, WindowStateWrite, WindowStateWrites } from "@noldova/desktop.protocol";

import type { IIpcEvent } from "../interfaces/i-ipc-event.js";
import type { ILayoutHandover } from "../interfaces/i-layout-handover.js";
import type { KnownDevice } from "../models/known-device.js";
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
  private readonly undecided: Map<string, Promise<void>> = new Map();
  private readonly unconfirmed: Map<string, JsonObject> = new Map();
  private changes: number = 0;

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
    await this.undecided.get(window);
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
    const { value } = WindowStateValue.fromJson(response.payload);
    if (this.written.get(window) === written) {
      this.noteDocuments(window, value);
      if (Object.isNull(value))
        this.unconfirmed.delete(window);
      else if (this.unconfirmed.has(window))
        this.unconfirmed.set(window, value);
    }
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
    const window = open.key;
    this.changes++;
    const before = this.undecided.get(window) ?? Promise.resolve();
    const write = before.then(() => decision).then(t => this.queue(window, () => this.keepUnlessForgottenAsync(window, t ? ifTaken : ifRefused)));
    this.undecided.set(window, write.then(() => undefined, () => undefined));
    return write;
  }

  public handOverAsync(handover: ILayoutHandover): Promise<boolean> {
    this.changes++;
    const { giver, taker } = handover;
    const writing = Promise.all([this.afterWrites(giver), this.afterWrites(taker)]).then(() => this.handOverNowAsync(handover));
    const written = writing.then(() => undefined, () => undefined);
    this.written.set(giver, written);
    this.written.set(taker, written);
    return writing;
  }

  public async forgetAsync(window: string): Promise<void> {
    this.withoutDocuments.delete(window);
    this.forgotten.add(window);
    await this.undecided.get(window);
    const forget = this.afterWrites(window).then(() => this.forgetNowAsync(window));
    this.written.set(window, forget);
    await forget;
  }

  public async confirmAllAsync(): Promise<readonly string[]> {
    for (let seen = -1; seen !== this.changes;) {
      seen = this.changes;
      await Promise.all(this.undecided.values());
      const confirmed = await Promise.all([...this.written.keys()].map(t => this.confirmInTurn(t)));
      if (!confirmed.every(t => t))
        return [Resources.layoutNotSavedForUpdate];
    }
    return [];
  }

  private confirmInTurn(window: string): Promise<boolean> {
    const confirming = this.afterWrites(window).then(() => this.confirmAsync(window));
    this.written.set(window, confirming.then(() => undefined));
    return confirming;
  }

  private async confirmAsync(window: string): Promise<boolean> {
    const value = this.unconfirmed.get(window);
    const device = await this.device.readAsync();
    if (Object.isUndefined(value) || Object.isNull(device))
      return true;
    const writes = new WindowStateWrites([new WindowStateWrite(new WindowStateKey(device, window), value)]).toJson();
    for (let attempt = 0; attempt < Resources.layoutConfirmAttempts; attempt++) {
      const failure = await this.writeToDiskAsync(writes);
      if (Object.isNull(failure)) {
        this.failures.delete(window);
        this.unconfirmed.delete(window);
        return true;
      }
      this.log(Resources.formatLayoutNotSavedForUpdate(failure));
    }
    return false;
  }

  private async writeToDiskAsync(writes: JsonObject): Promise<string | null> {
    try {
      const { failure } = await this.runtime.callAsync(ShellMethods.writeWindowLayouts, writes, undefined, undefined, undefined, Resources.layoutWriteTimeout);
      return failure?.message ?? null;
    }
    catch (error) {
      return String(error);
    }
  }

  private write(window: string, value: JsonObject): Promise<JsonObject> {
    this.changes++;
    this.noteDocuments(window, value);
    const undecided = this.undecided.get(window);
    const queue = (): Promise<JsonObject> => this.queue(window, () => this.keepAsync(window, value));
    return Object.isUndefined(undecided) ? queue() : undecided.then(queue);
  }

  private queue(window: string, keepAsync: () => Promise<JsonObject>): Promise<JsonObject> {
    const write = this.afterWrites(window).then(keepAsync);
    this.written.set(window, write.then(() => undefined, (error: unknown) => {
      this.failures.set(window, String(error));
    }));
    return write;
  }

  private async handOverNowAsync({ giver, rest, taker, layout, isReadyAsync, canStillMove }: ILayoutHandover): Promise<boolean> {
    const device = await this.device.readAsync();
    if (Object.isNull(device) || !await isReadyAsync() || !this.runtime.isConnected || !canStillMove())
      return false;
    const layouts = [[taker, layout] as const, ...this.forgotten.has(giver) ? [] : [[giver, rest] as const]];
    const isTaken = await this.saveTogetherAsync(new WindowStateWrites(layouts.map(([window, value]) => new WindowStateWrite(new WindowStateKey(device, window), value))));
    if (isTaken)
      for (const [window, value] of layouts) {
        this.failures.delete(window);
        this.unconfirmed.delete(window);
        this.noteDocuments(window, value);
      }
    return isTaken;
  }

  private async saveTogetherAsync(writes: WindowStateWrites): Promise<boolean> {
    let isInDoubt = false;
    for (;;) {
      const response = await this.runtime.callAsync(ShellMethods.writeWindowLayouts, writes.toJson(), undefined, undefined, undefined, Resources.layoutWriteTimeout);
      const failure = response.failure;
      if (Object.isUndefined(failure))
        return true;
      const isAnswered = !Resources.unansweredCodes.includes(failure.code);
      const isStored = isAnswered && (isInDoubt ? await this.areStoredAsync(writes) : false);
      if (isStored === true)
        return true;
      if (isAnswered && isStored === false) {
        this.log(Resources.formatLayoutsNotHandedOver(failure.message));
        return false;
      }
      isInDoubt = true;
      await new Promise(resolve => setTimeout(resolve, Resources.layoutAskPause));
    }
  }

  private async areStoredAsync({ writes }: WindowStateWrites): Promise<boolean | null> {
    const stored = await Promise.all(writes.map(t => this.runtime.callAsync(ShellMethods.readWindowLayout, t.key.toJson())));
    return stored.some(t => t.hasFailed) ? null : stored.every((t, index) => JSON.stringify(WindowStateValue.fromJson(t.payload).value) === JSON.stringify(writes[index]?.value));
  }

  private keepUnlessForgottenAsync(window: string, value: JsonObject): Promise<JsonObject> {
    return this.forgotten.has(window) ? Promise.resolve({ [Resources.payloadField]: null }) : this.keepAsync(window, value);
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
    this.unconfirmed.delete(window);
    const device = await this.device.readAsync();
    const failure = Object.isNull(device) ? Resources.deviceNotIdentified
      : (await this.runtime.callAsync(ShellMethods.forgetWindowState, new WindowStateKey(device, window).toJson())).failure?.message;
    if (!Object.isUndefined(failure))
      this.log(Resources.formatWindowStateNotForgotten(failure));
  }

  private async keepAsync(window: string, value: JsonObject): Promise<JsonObject> {
    this.unconfirmed.set(window, value);
    const device = await this.device.readAsync();
    const response = Object.isNull(device) ? Response.failure(null, new Failure(FailureCode.Unavailable, Resources.deviceNotIdentified))
      : await this.runtime.callAsync(ShellMethods.writeWindowLayout, new WindowStateWrite(new WindowStateKey(device, window), value).toJson(), undefined, undefined, undefined,
        Resources.layoutWriteTimeout);
    const failure = response.failure?.message;
    if (Object.isUndefined(failure))
      this.failures.delete(window);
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
