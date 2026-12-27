/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { CommandRun, LauncherEntry, LauncherReport } from "@noldova/desktop.protocol";

import { Resources } from "../../resources.js";

export class LauncherEntries {
  private readonly order: readonly string[];
  private readonly changed: () => void;
  private readonly lists: Map<string, readonly LauncherEntry[]> = new Map();
  private sequence: number = 0;

  public constructor(order: readonly string[], changed: () => void) {
    this.order = [...order];
    this.changed = changed;
  }

  public get report(): LauncherReport {
    const lists = [...this.lists].sort(([left], [right]) => this.order.indexOf(left) - this.order.indexOf(right));
    return new LauncherReport(lists.flatMap(([, t]) => t).slice(0, Resources.launcherEntryLimit), this.sequence);
  }

  public set(owner: string, entries: readonly LauncherEntry[]): void {
    if (entries.length === 0) {
      this.clear(owner);
      return;
    }
    this.lists.set(owner, entries.map(t => LauncherEntries.copy(t)));
    this.notify();
  }

  public clear(owner: string): void {
    if (this.lists.delete(owner))
      this.notify();
  }

  private static copy(entry: LauncherEntry): LauncherEntry {
    return new LauncherEntry(entry.name, entry.title, new CommandRun(entry.open.name, structuredClone(entry.open.commandArguments)), entry.image, entry.iconFile);
  }

  private notify(): void {
    this.sequence++;
    this.changed();
  }
}
