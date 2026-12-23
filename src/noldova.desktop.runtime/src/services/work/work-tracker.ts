/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type WaitingItem, WorkCount, WorkKind, WorkReport } from "@noldova/desktop.protocol";

import { TrackedWaiting } from "../../models/tracked-waiting.js";
import { TrackedWork } from "../../models/tracked-work.js";
import { WaitingHandle } from "../../models/waiting-handle.js";
import { WorkItem } from "../../models/work-item.js";

export class WorkTracker {
  private readonly items: Map<WorkItem, TrackedWork> = new Map();
  private readonly waiting: Map<WaitingHandle, TrackedWaiting> = new Map();
  private readonly changed: () => void;
  private sequence: number = 0;
  private isClosed: boolean = false;

  public constructor(changed: () => void) {
    this.changed = changed;
  }

  public get isEmpty(): boolean {
    return this.items.size === 0;
  }

  public get descriptions(): readonly string[] {
    return [...this.items.keys()].map(t => t.description);
  }

  public get ids(): readonly string[] {
    return [...this.items.keys()].map(t => t.id);
  }

  public get report(): WorkReport {
    return new WorkReport(this.descriptions, this.sequence, this.count(), [...this.waiting.values()].map(t => t.item));
  }

  public begin(description: string, owner: string = String.empty, kind: WorkKind | null = WorkKind.task): WorkItem {
    const item = new WorkItem(description, t => this.end(t));
    this.items.set(item, new TrackedWork(owner, kind));
    if (this.isClosed)
      item.cancel();
    this.notify();
    return item;
  }

  public wait(item: WaitingItem, owner: string = String.empty): WaitingHandle {
    const handle = new WaitingHandle(t => {
      if (this.waiting.delete(t))
        this.notify();
    });
    this.waiting.set(handle, new TrackedWaiting(owner, item));
    this.notify();
    return handle;
  }

  public close(): void {
    this.isClosed = true;
    this.cancelAll();
  }

  public cancelAll(): void {
    for (const item of this.items.keys())
      item.cancel();
  }

  public endOwnedBy(owner: string): void {
    const owned = [...this.items].filter(([, t]) => t.owner === owner).map(([t]) => t);
    const waiting = [...this.waiting].filter(([, t]) => t.owner === owner).map(([t]) => t);
    if (owned.length === 0 && waiting.length === 0)
      return;
    for (const item of owned) {
      item.cancel();
      this.items.delete(item);
    }
    for (const handle of waiting)
      this.waiting.delete(handle);
    this.notify();
  }

  private count(): readonly WorkCount[] | null {
    const kinds = [...this.items.values()].map(t => t.kind);
    if (kinds.every(t => !Object.isNull(t) && t.isSameAs(WorkKind.task)))
      return null;
    const counted = kinds.filter(t => !Object.isNull(t));
    return counted
      .filter((t, index) => counted.findIndex(u => u.isSameAs(t)) === index)
      .map(t => new WorkCount(t, counted.filter(u => u.isSameAs(t)).length));
  }

  private end(item: WorkItem): void {
    if (this.items.delete(item))
      this.notify();
  }

  private notify(): void {
    this.sequence++;
    this.changed();
  }
}
