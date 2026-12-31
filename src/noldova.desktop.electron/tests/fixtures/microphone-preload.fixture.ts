/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createRequire, Module } from "node:module";
import path from "node:path";
import { setImmediate } from "node:timers/promises";

import "@noldova/context.core";

export class MicrophonePreloadFixture {
  public readonly sent: (readonly [channel: string, value: unknown])[] = [];
  public readonly asked: unknown[] = [];
  public readonly audio: unknown[] = [];
  public readonly ended: (() => void)[] = [];
  public closed: number = 0;
  public refusal: unknown = null;
  public address: string = "desktop-microphone://listener/";

  public async loadAsync(...pieces: (readonly number[])[]): Promise<void> {
    const require = createRequire(import.meta.url);
    const preloadPath = path.join(path.dirname(require.resolve("@noldova/desktop.electron/package.json")), "microphone-preload.cjs");
    const electronPath = createRequire(preloadPath).resolve("electron");
    const fake = new Module(electronPath);
    fake.filename = electronPath;
    fake.loaded = true;
    fake.exports = { ipcRenderer: { send: (channel: string, value: unknown): unknown => this.sent.push([channel, value]) } };
    const replaced = Object.entries(this.createPage(pieces)).map(([name, value]) => {
      const original = Object.getOwnPropertyDescriptor(globalThis, name);
      Object.defineProperty(globalThis, name, { configurable: true, value });
      return [name, original] as const;
    });
    require.cache[electronPath] = fake;
    try {
      require(preloadPath);
      await setImmediate();
    }
    finally {
      delete require.cache[electronPath];
      delete require.cache[preloadPath];
      for (const [name, original] of replaced)
        if (Object.isUndefined(original))
          Reflect.deleteProperty(globalThis, name);
        else
          Object.defineProperty(globalThis, name, original);
    }
  }

  public samples(): string {
    return this.sent.filter(([channel]) => channel === "desktop:microphoneSound").map(([, value]) => {
      if (!(value instanceof Uint8Array))
        return "no bytes";
      const view = new DataView(value.buffer, value.byteOffset, value.byteLength);
      const all = Array.from({ length: value.byteLength / 2 }, (_, i) => view.getInt16(i * 2, true));
      return `${all.length}:${[...new Set(all)].join(",")}`;
    }).join("|");
  }

  private createPage(pieces: (readonly number[])[]): Readonly<Record<string, unknown>> {
    const { asked, audio, ended } = this;
    const track = { addEventListener: (_event: string, listener: () => void): unknown => ended.push(listener) };
    const stream = { getAudioTracks: () => [track] };
    const waiting = pieces.map(t => ({
      numberOfFrames: t.length,
      copyTo: (target: Float32Array, options: unknown): void => {
        audio.push(options);
        target.set(t);
      },
      close: (): number => this.closed++
    }));
    return {
      location: { href: this.address },
      navigator: { mediaDevices: { getUserMedia: (constraints: unknown): Promise<unknown> => {
        asked.push(constraints);
        return Object.isNull(this.refusal) ? Promise.resolve(stream) : Promise.reject(this.refusal);
      } } },
      AudioContext: class {
        public constructor(options: unknown) {
          audio.push(options);
        }

        public createMediaStreamDestination(): object {
          return { stream };
        }

        public createMediaStreamSource(): object {
          return { connect: (): void => undefined };
        }
      },
      MediaStreamTrackProcessor: class {
        public readonly readable: object = { getReader: () => ({
          read: (): Promise<object> => {
            const value = waiting.shift();
            return Promise.resolve(Object.isUndefined(value) ? { done: true } : { done: false, value });
          }
        }) };
      }
    };
  }
}
