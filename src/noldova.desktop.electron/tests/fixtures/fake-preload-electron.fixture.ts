/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createRequire, Module } from "node:module";
import path from "node:path";

import "@noldova/context.core";
import { Assert } from "@noldova/context.testing";

import { PreloadSettings } from "../../src/models/preload-settings.js";
import { FakeStorage } from "./fake-storage.fixture.js";
import { ListenerRegistry } from "./listener-registry.fixture.js";

interface IMainWorldScript {
  readonly func: (...values: readonly unknown[]) => void;
  readonly args: readonly unknown[];
}

export class FakePreloadElectron {
  private static readonly STORAGE: string = "localStorage";
  private static readonly ARGUMENT: string = new PreloadSettings(null, false, "main", false, false, false).toArgument();

  private readonly listeners: ListenerRegistry = new ListenerRegistry();
  private readonly exposed: Map<string, Record<string, unknown>> = new Map();

  public readonly ran: IMainWorldScript[] = [];
  public readonly paths: Map<object, string> = new Map();
  public readonly failures: Map<object, Error> = new Map();
  public readonly sent: unknown[][] = [];
  public readonly invoked: unknown[][] = [];
  public readonly waited: unknown[][] = [];
  public readonly storageUses: number[] = [];
  public answer: (values: readonly unknown[]) => unknown = values => values.length % 2 === 0;
  public readonly contextBridge: object = {
    exposeInMainWorld: (name: string, api: Record<string, unknown>): void => {
      this.exposed.set(name, api);
    },
    executeInMainWorld: (script: IMainWorldScript): void => {
      this.ran.push(script);
    }
  };

  public readonly ipcRenderer: object = {
    send: (...values: unknown[]): void => {
      this.sent.push(values);
    },
    sendSync: (...values: unknown[]): unknown => {
      this.waited.push(values);
      return this.answer(values);
    },
    invoke: (...values: unknown[]): Promise<unknown> => {
      this.invoked.push(values);
      return Promise.resolve(this.answer(values));
    },
    on: (channel: string, listener: (...values: never[]) => unknown): void => this.listeners.add(channel, listener),
    removeListener: (channel: string, listener: (...values: never[]) => unknown): void => this.listeners.remove(channel, listener)
  };

  public readonly webUtils: object = {
    getPathForFile: (file: unknown): string => {
      if (!Object.isObject(file))
        throw new TypeError("Not a file.");
      const failure = this.failures.get(file);
      if (!Object.isUndefined(failure))
        throw failure;
      return this.paths.get(file) ?? String.empty;
    }
  };

  public static load(argument: string | null = FakePreloadElectron.ARGUMENT, storage: FakeStorage = FakeStorage.moved()): FakePreloadElectron {
    const electron = new FakePreloadElectron();
    electron.loadWith(storage, argument);
    return electron;
  }

  public static prepare(answer: (values: readonly unknown[]) => unknown): FakePreloadElectron {
    const electron = new FakePreloadElectron();
    electron.answer = answer;
    return electron;
  }

  public loadWith(storage: FakeStorage, argument: string | null = FakePreloadElectron.ARGUMENT): void {
    const require = createRequire(import.meta.url);
    const preloadPath = path.join(path.dirname(require.resolve("@noldova/desktop.electron/package.json")), "preload.cjs");
    const electronPath = createRequire(preloadPath).resolve("electron");
    const fake = new Module(electronPath);
    fake.filename = electronPath;
    fake.loaded = true;
    fake.exports = this;
    const added = Object.isNull(argument) ? [] : [argument];
    process.argv.push(...added);
    require.cache[electronPath] = fake;
    const kept = Object.getOwnPropertyDescriptor(globalThis, FakePreloadElectron.STORAGE);
    Object.defineProperty(globalThis, FakePreloadElectron.STORAGE, {
      configurable: true,
      get: () => {
        this.storageUses.push(this.waited.length);
        return storage;
      }
    });
    try {
      require(preloadPath);
    }
    finally {
      if (Object.isUndefined(kept))
        Reflect.deleteProperty(globalThis, FakePreloadElectron.STORAGE);
      else
        Object.defineProperty(globalThis, FakePreloadElectron.STORAGE, kept);
      delete require.cache[electronPath];
      delete require.cache[preloadPath];
      process.argv.splice(process.argv.length - added.length, added.length);
    }
  }

  public api(name: string): Record<string, unknown> {
    const api = this.exposed.get(name);
    Assert.isDefined(api);
    return api;
  }

  public emit(channel: string, ...values: unknown[]): void {
    this.listeners.emit(channel, {}, ...values);
  }

  public count(channel: string): number {
    return this.listeners.count(channel);
  }
}
