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
  private static readonly GLOBALS: readonly string[] = ["FontFace", "document"];

  public readonly asked: string[] = [];
  public readonly added: string[] = [];
  public loads: number = 0;

  public load(fonts: unknown): void {
    const { asked, added } = this;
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
    const values = [FontFaceDouble, { fonts: { add: (face: FontFaceDouble): unknown => added.push(face.text) } }];
    const kept = DeveloperToolsPreloadFixture.GLOBALS.map(t => Object.getOwnPropertyDescriptor(globalThis, t));
    const require = createRequire(import.meta.url);
    const preloadPath = path.join(path.dirname(require.resolve("@noldova/desktop.electron/package.json")), "developer-tools-preload.cjs");
    const electronPath = createRequire(preloadPath).resolve("electron");
    const fake = new Module(electronPath);
    fake.filename = electronPath;
    fake.loaded = true;
    fake.exports = {
      ipcRenderer: {
        sendSync: (channel: string): unknown => {
          asked.push(channel);
          return fonts;
        }
      }
    };
    require.cache[electronPath] = fake;
    for (const [index, name] of DeveloperToolsPreloadFixture.GLOBALS.entries())
      Object.defineProperty(globalThis, name, { configurable: true, value: values[index] });
    try {
      require(preloadPath);
    }
    finally {
      for (const [index, name] of DeveloperToolsPreloadFixture.GLOBALS.entries()) {
        const descriptor = kept[index];
        if (Object.isUndefined(descriptor))
          Reflect.deleteProperty(globalThis, name);
        else
          Object.defineProperty(globalThis, name, descriptor);
      }
      delete require.cache[electronPath];
      delete require.cache[preloadPath];
    }
  }
}
