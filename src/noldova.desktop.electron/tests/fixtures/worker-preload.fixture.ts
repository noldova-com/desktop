/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createRequire, Module } from "node:module";
import path from "node:path";
import { type Context, createContext, runInContext } from "node:vm";

export class WorkerPreloadFixture {
  public readonly calls: string[] = [];
  public readonly ran: string[] = [];
  private readonly world: Context = createContext();

  public load(...answers: unknown[]): void {
    const { calls, ran, world } = this;
    runInContext("globalThis.WebTransport = class {}; globalThis.BackgroundFetchManager = class {}; globalThis.ServiceWorkerRegistration = class { get backgroundFetch() { return {}; } };", world);
    const require = createRequire(import.meta.url);
    const preloadPath = path.join(path.dirname(require.resolve("@noldova/desktop.electron/package.json")), "worker-preload.cjs");
    const electronPath = createRequire(preloadPath).resolve("electron");
    const fake = new Module(electronPath);
    fake.filename = electronPath;
    fake.loaded = true;
    fake.exports = {
      contextBridge: {
        executeInMainWorld: ({ func }: { readonly func: () => void }): void => {
          const text = String(func);
          ran.push(text);
          runInContext(`(${text})()`, world);
        }
      },
      ipcRenderer: {
        sendSync: (channel: string): unknown => {
          calls.push(`ask ${channel} ${this.read("typeof WebTransport")}`);
          return answers.shift();
        },
        send: (channel: string): unknown => calls.push(`send ${channel}`)
      }
    };
    require.cache[electronPath] = fake;
    try {
      require(preloadPath);
    }
    finally {
      delete require.cache[electronPath];
      delete require.cache[preloadPath];
    }
  }

  public read(expression: string): string {
    return String(runInContext(expression, this.world));
  }
}
