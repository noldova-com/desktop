/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IAppUpdates } from "../../interfaces/i-app-updates.js";
import type { AppUpdates } from "./app-updates.js";

export class ModuleAppUpdates implements IAppUpdates {
  private readonly updates: AppUpdates;
  private readonly registrations: Disposable[];
  private readonly stopping: AbortSignal;

  public constructor(updates: AppUpdates, registrations: Disposable[], stopping: AbortSignal) {
    this.updates = updates;
    this.registrations = registrations;
    this.stopping = stopping;
  }

  public get isPreparing(): boolean {
    return this.updates.isPreparing;
  }

  public onChanged(listener: () => void): () => void {
    if (this.stopping.aborted)
      return () => undefined;
    const registration = this.updates.onChanged(listener);
    this.registrations.push(registration);
    return () => registration[Symbol.dispose]();
  }
}
