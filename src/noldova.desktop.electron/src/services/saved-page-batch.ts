/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";

import "@noldova/context.core";

import type { IBrowserLink } from "../interfaces/i-browser-link.js";
import type { WebViewSessionRemoval } from "../models/web-view-session-removal.js";
import { Resources } from "../resources.js";
import { SavedPageFile } from "./saved-page-file.js";

export class SavedPageBatch {
  public readonly windowId: number;
  private readonly files = new Map<string, string>();
  private readonly waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  private readonly ended: () => void;
  private timer: AbortController | null = null;

  public constructor(windowId: number, waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>, ended: () => void) {
    this.windowId = windowId;
    this.waitAsync = waitAsync;
    this.ended = ended;
  }

  public offer(link: IBrowserLink): IBrowserLink {
    if (!link.address.startsWith(Resources.fileProtocol))
      return link;
    const instance = randomUUID();
    this.files.set(instance, link.address);
    if (Object.isNull(this.timer))
      this.resetTimer();
    return { address: SavedPageFile.displayOf(link.address), isStartup: link.isStartup, instance };
  }

  public has(instance: string): boolean {
    return this.files.has(instance);
  }

  public take(instance: string): string | undefined {
    const file = this.files.get(instance);
    if (this.files.delete(instance))
      this.resetTimer();
    return file;
  }

  public remove(removal: WebViewSessionRemoval | null): void {
    for (const [instance, address] of this.files)
      if (Object.isNull(removal) || removal.covers(SavedPageFile.displayOf(address)))
        this.files.delete(instance);
    if (this.files.size === 0)
      this.resetTimer();
  }

  // The window opens tabs in order. Count idle time only since the last tab in this delivery took its file.
  private resetTimer(): void {
    this.timer?.abort();
    if (this.files.size === 0) {
      this.ended();
      return;
    }
    const timer = new AbortController();
    this.timer = timer;
    void this.waitAsync(Resources.savedPageOfferLimit, timer.signal).then(() => {
      if (!timer.signal.aborted)
        this.remove(null);
    }, () => undefined);
  }
}
