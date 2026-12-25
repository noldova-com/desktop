/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Task } from "electron";

import "@noldova/context.core";
import type { JsonObject } from "@noldova/context.json";
import type { IApplicationHost, ICommandLineHost } from "@noldova/desktop.electron";

import type { FakeDockHost } from "./fake-dock-host.fixture.js";
import { FakePreventableEvent } from "./fake-preventable-event.fixture.js";
import { ListenerRegistry } from "./listener-registry.fixture.js";

export class FakeApplicationHost implements IApplicationHost {
  private static readonly READ_EACH_TIME: string = "disable-gpu-process-crash-limit";

  private readonly listeners: ListenerRegistry = new ListenerRegistry();
  private readonly readiness: PromiseWithResolvers<void> = Promise.withResolvers<void>();

  public readonly calls: string[] = [];
  public exiting: () => void = () => undefined;
  public readonly isPackaged: boolean;
  public hasLock: boolean;
  public readonly lockData: (JsonObject | undefined)[] = [];
  public systemLanguages: string[] = ["en-US"];
  public isInApplications: boolean = true;
  public dock: FakeDockHost | undefined = undefined;
  public readonly userTasks: Task[][] = [];
  public pathFailure: Error | null = null;
  public downloads: string | null = "Downloads";
  public sessionData: string | null = "missing-session-data";
  public temporary: string = "temporary";
  public isReady: boolean = false;
  public readonly switches: Map<string, string> = new Map();
  public readonly commandLine: ICommandLineHost = {
    appendSwitch: (name, value) => void this.calls.push(name === FakeApplicationHost.READ_EACH_TIME ? `appendSwitch ${name}` : this.refuseAfterReady(`appendSwitch ${name} ${value}`)),
    removeSwitch: name => void this.calls.push(`removeSwitch ${name}`),
    getSwitchValue: name => this.switches.get(name) ?? String.empty,
    hasSwitch: name => this.switches.has(name)
  };

  public constructor(hasLock: boolean, isPackaged: boolean) {
    this.hasLock = hasLock;
    this.isPackaged = isPackaged;
  }

  public isInApplicationsFolder(): boolean {
    return this.isInApplications;
  }

  public setName(name: string): void {
    this.calls.push(`setName ${name}`);
  }

  public setAppUserModelId(id: string): void {
    this.calls.push(`setAppUserModelId ${id}`);
  }

  public setUserTasks(tasks: Task[]): boolean {
    this.userTasks.push(tasks);
    return true;
  }

  public setDesktopName(name: string): void {
    this.calls.push(`setDesktopName ${name}`);
  }

  public setPath(name: string, path: string): void {
    if (!Object.isNull(this.pathFailure))
      throw this.pathFailure;
    if (name === "downloads")
      this.downloads = path;
    else
      this.calls.push(this.refuseAfterReady(`setPath ${name} ${path}`));
  }

  public getPath(name: string): string {
    if (name === "temp")
      return this.temporary;
    const path = name === "sessionData" ? this.sessionData : this.downloads;
    if (Object.isNull(path))
      throw new Error(`Failed to get '${name}' path`);
    return path;
  }

  public requestSingleInstanceLock(additionalData?: JsonObject): boolean {
    this.calls.push("requestSingleInstanceLock");
    this.lockData.push(additionalData);
    return this.hasLock;
  }

  public releaseSingleInstanceLock(): void {
    this.calls.push("releaseSingleInstanceLock");
  }

  public getPreferredSystemLanguages(): string[] {
    return this.systemLanguages;
  }

  public enableSandbox(): void {
    this.calls.push(this.refuseAfterReady("enableSandbox"));
    this.switches.delete("no-sandbox");
  }

  public quit(): void {
    this.tryQuit();
  }

  public quitFully(): void {
    if (this.tryQuit())
      this.listeners.emit("will-quit");
  }

  public relaunch(options?: { execPath: string, args: string[] }): void {
    this.calls.push(Object.isUndefined(options) ? "relaunch" : `relaunch ${options.execPath} ${JSON.stringify(options.args)}`);
  }

  public exit(exitCode: number): void {
    this.calls.push(`exit ${exitCode}`);
    this.exiting();
  }

  public show(): void {
    this.calls.push("show");
  }

  public whenReady(): Promise<unknown> {
    return this.readiness.promise;
  }

  public on(event: string, listener: (...values: never[]) => unknown): this {
    this.listeners.add(event, listener);
    return this;
  }

  public async becomeReadyAsync(): Promise<void> {
    this.isReady = true;
    this.readiness.resolve();
    await this.readiness.promise;
    await Promise.resolve();
  }

  public emit(event: string, ...values: unknown[]): void {
    this.listeners.emit(event, ...values);
  }

  public count(event: string): number {
    return this.listeners.count(event);
  }

  public refuseAfterReady(call: string): string {
    if (this.isReady)
      throw new Error(`${call} can only be called before app is ready`);
    return call;
  }

  private tryQuit(): boolean {
    const event = new FakePreventableEvent();
    this.listeners.emit("before-quit", event);
    this.calls.push(event.isPrevented ? "quit prevented" : "quit");
    return !event.isPrevented;
  }
}
