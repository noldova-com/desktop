/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Writable } from "node:stream";

import type { ClientClosure } from "../../models/client-closure.js";
import { Registration } from "../../models/registration.js";
import { Resources } from "../../resources.js";
import type { ClientClosures } from "./client-closures.js";

export class WindowKeys {
  private readonly listeners: Set<{ readonly listener: (keys: ReadonlySet<string>) => void | Promise<void> }> = new Set();
  private readonly heard: Map<number, Set<string>> = new Map();
  private readonly keys: Set<string> = new Set();
  private readonly diagnostics: Writable;
  private isKnown: boolean = false;

  public constructor(closures: ClientClosures, diagnostics: Writable) {
    this.diagnostics = diagnostics;
    closures.listen(t => this.close(t));
  }

  public listen(listener: (keys: ReadonlySet<string>) => void | Promise<void>): Registration {
    const entry = { listener };
    this.listeners.add(entry);
    if (this.isKnown)
      this.tell(entry);
    return new Registration(() => this.listeners.delete(entry));
  }

  public hear(connection: number, key: string): void {
    const heard = this.heard.get(connection) ?? new Set<string>();
    heard.add(key);
    this.heard.set(connection, heard);
    if (this.isKnown)
      this.keys.add(key);
  }

  public receive(connection: number, keys: readonly string[]): void {
    this.keys.clear();
    for (const key of [...keys, ...this.heard.get(connection) ?? []])
      this.keys.add(key);
    this.isKnown = true;
    for (const entry of [...this.listeners])
      if (this.listeners.has(entry))
        this.tell(entry);
  }

  private tell(entry: { readonly listener: (keys: ReadonlySet<string>) => void | Promise<void> }): void {
    Promise.try(() => entry.listener(this.keys)).catch((error: unknown) => this.diagnostics.write(Resources.formatWindowKeysNotHeard(String(error))));
  }

  private close(closure: ClientClosure): void {
    if (Object.isNull(closure.window)) {
      this.heard.delete(closure.connection);
      return;
    }
    if (!closure.isForgotten || Object.isNull(closure.windowKey))
      return;
    this.heard.get(closure.connection)?.delete(closure.windowKey);
    this.keys.delete(closure.windowKey);
  }
}
