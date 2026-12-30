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

export class DeveloperToolsPreloadFixture {
  private static readonly GLOBALS: readonly string[] = ["FontFace", "document", "DevToolsHost", "DevToolsAPI", "location", "addEventListener", "dispatchEvent"];
  private static readonly OWN_GLOBALS: readonly string[] = ["desktopOfferDocks", "desktopCloseTools"];

  public readonly asked: string[] = [];
  public readonly added: string[] = [];
  public readonly sent: string[] = [];
  public readonly answers: string[] = [];
  public readonly told: string[] = [];
  public loads: number = 0;
  public address: string = "devtools://devtools/bundled/devtools_app.html";
  private readonly page: EventTarget = new EventTarget();
  private readonly listeners: Map<string, (event: unknown, value: unknown) => void> = new Map();
  private restore: () => void = () => undefined;

  public load(fonts: unknown, messages: readonly string[] = []): void {
    try {
      this.open(fonts, messages);
    }
    finally {
      this.close();
    }
  }

  public close(): void {
    this.restore();
  }

  public tell(channel: string, value: unknown): void {
    this.listeners.get(channel)?.(null, value);
  }

  public send(message: string): void {
    (Reflect.get(globalThis, "DevToolsHost") as { sendMessageToEmbedder(text: string): void }).sendMessageToEmbedder(message);
  }

  public open(fonts: unknown, messages: readonly string[] = []): void {
    const { asked, added, sent, answers, told, page, listeners } = this;
    const count = (): Promise<void> => {
      this.loads += 1;
      return Promise.reject(new Error("The font is damaged."));
    };
    class FontFaceDouble {
      public readonly text: string;

      public constructor(family: string, bytes: Uint8Array, descriptors: { readonly weight: string; readonly style: string }) {
        this.text = `${family} ${[...bytes].join("/")} ${descriptors.weight} ${descriptors.style}`;
      }

      public load(): Promise<void> {
        return count();
      }
    }
    const values = [FontFaceDouble, { fonts: { add: (face: FontFaceDouble): unknown => added.push(face.text) } }, undefined, {
      embedderMessageAck: (id: number, answer: unknown): unknown => answers.push(`${id} ${JSON.stringify(answer)}`),
      dispatchMessage: (text: string): unknown => answers.push(text)
    }, { href: this.address }, page.addEventListener.bind(page), page.dispatchEvent.bind(page)];
    const kept = DeveloperToolsPreloadFixture.GLOBALS.map(t => Object.getOwnPropertyDescriptor(globalThis, t));
    const require = createRequire(import.meta.url);
    const preloadPath = path.join(path.dirname(require.resolve("@noldova/desktop.electron/package.json")), "developer-tools-preload.cjs");
    const electronPath = createRequire(preloadPath).resolve("electron");
    const fake = new Module(electronPath);
    fake.filename = electronPath;
    fake.loaded = true;
    fake.exports = {
      contextBridge: { executeInMainWorld: ({ func, args }: { readonly func: (...values: unknown[]) => void; readonly args: readonly unknown[] }): void => func(...args) },
      ipcRenderer: {
        sendSync: (channel: string): unknown => {
          asked.push(channel);
          return fonts;
        },
        send: (channel: string, value: unknown): unknown => told.push(`${channel} ${String(value)}`),
        on: (channel: string, listener: (event: unknown, value: unknown) => void): unknown => listeners.set(channel, listener)
      }
    };
    require.cache[electronPath] = fake;
    for (const [index, name] of DeveloperToolsPreloadFixture.GLOBALS.entries())
      Object.defineProperty(globalThis, name, { configurable: true, value: values[index] });
    class HostDouble {
      public sendMessageToEmbedder(text: string): void {
        sent.push(text);
      }
    }
    this.restore = (): void => {
      this.restore = () => undefined;
      for (const [index, name] of DeveloperToolsPreloadFixture.GLOBALS.entries()) {
        const descriptor = kept[index];
        if (Object.isUndefined(descriptor))
          Reflect.deleteProperty(globalThis, name);
        else
          Object.defineProperty(globalThis, name, descriptor);
      }
      for (const name of DeveloperToolsPreloadFixture.OWN_GLOBALS)
        Reflect.deleteProperty(globalThis, name);
      delete require.cache[electronPath];
      delete require.cache[preloadPath];
    };
    require(preloadPath);
    Reflect.set(globalThis, "DevToolsHost", new HostDouble());
    for (const message of messages)
      this.send(message);
  }
}
