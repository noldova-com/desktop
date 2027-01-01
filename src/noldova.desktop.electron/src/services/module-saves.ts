/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { WindowRegistry } from "../models/window-registry.js";
import { Resources } from "../resources.js";
import type { OpenWindow } from "./open-window.js";

export class ModuleSaves {
  private readonly windows: WindowRegistry;
  private readonly holds: Map<OpenWindow, Map<string, readonly string[]>> = new Map();

  public constructor(windows: WindowRegistry) {
    this.windows = windows;
  }

  public async saveAsync(asker: OpenWindow | null, moduleId: unknown, moduleIds: unknown): Promise<readonly object[] | null> {
    const ids: readonly unknown[] = Array.isArray(moduleIds) ? moduleIds : [null];
    if (Object.isNull(asker) || !Object.isString(moduleId) || !ids.every(t => Object.isString(t)))
      return null;
    this.holdsOf(asker).set(moduleId, ids);
    this.tell();
    return await Promise.all(this.windows.all.filter(t => t !== asker && !t.window.isDestroyed())
      .map(async t => ({ key: t.key, title: t.window.getTitle(), failures: await t.saveModulesAsync(ids) })));
  }

  public release(asker: OpenWindow | null, moduleId: unknown): boolean {
    if (Object.isNull(asker) || !Object.isString(moduleId) || this.holds.get(asker)?.delete(moduleId) !== true)
      return false;
    this.tell();
    return true;
  }

  public listHeld(window: OpenWindow | null): readonly string[] {
    return [...new Set([...this.holds].filter(([asker]) => asker !== window).flatMap(([, holds]) => [...holds.values()].flat()))];
  }

  private holdsOf(asker: OpenWindow): Map<string, readonly string[]> {
    const known = this.holds.get(asker);
    if (!Object.isUndefined(known))
      return known;
    const holds = new Map<string, readonly string[]>();
    this.holds.set(asker, holds);
    this.windows.findPage(asker.window.webContents.id)?.signal.addEventListener(Resources.abortEvent, () => {
      this.holds.delete(asker);
      this.tell();
    }, { once: true });
    return holds;
  }

  private tell(): void {
    for (const window of this.windows.all)
      if (!window.window.isDestroyed())
        window.window.webContents.send(Resources.heldModulesChannel, this.listHeld(window));
  }
}
