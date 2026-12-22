/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Writable } from "node:stream";

import { Registration } from "../../models/registration.js";
import { Resources } from "../../resources.js";

export class AppUpdates {
  private readonly diagnostics: Writable;
  private readonly listeners: Set<() => void> = new Set();
  private isPreparingValue: boolean = false;

  public constructor(diagnostics: Writable) {
    this.diagnostics = diagnostics;
  }

  public get isPreparing(): boolean {
    return this.isPreparingValue;
  }

  public begin(): void {
    this.change(true);
  }

  public end(): void {
    this.change(false);
  }

  public onChanged(listener: () => void): Registration {
    const entry = (): void => listener();
    this.listeners.add(entry);
    return new Registration(() => this.listeners.delete(entry));
  }

  private change(isPreparing: boolean): void {
    if (this.isPreparingValue === isPreparing)
      return;
    this.isPreparingValue = isPreparing;
    for (const listener of [...this.listeners])
      this.tell(listener);
  }

  private tell(listener: () => void): void {
    if (!this.listeners.has(listener))
      return;
    try {
      listener();
    }
    catch (error) {
      this.diagnostics.write(Resources.formatAppUpdateNotHeard(String(error)));
    }
  }
}
