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
    const { value } = WindowStateValue.fromJson(response.payload);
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

  public async seedAsync(window: string, layout: JsonObject): Promise<boolean> {
    return Object.hasOwn(await this.write(window, layout), Resources.payloadField);
  }

  private write(window: string, value: JsonObject): Promise<JsonObject> {
    this.noteDocuments(window, value);
    const write = this.afterWrites(window).then(() => this.keepAsync(window, value));
    this.written.set(window, write.then(() => undefined, (error: unknown) => {
      this.failures.set(window, String(error));
    }));
    return write;
  }

  public forgetAsync(window: string): Promise<void> {
    this.withoutDocuments.delete(window);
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
