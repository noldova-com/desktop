/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { WebViewLink } from "../models/web-view-link.js";
import type { WebViewPoint } from "../models/web-view-point.js";
import { Resources } from "../resources.js";

export class WebViewLinkWatch {
  private readonly tell: (link: WebViewLink | null) => void;
  private readonly findAsync: (address: string, isFocusCounted: boolean) => Promise<boolean> | undefined;
  private readonly reachAsync: (address: string) => Promise<unknown> | undefined;
  private readonly waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  private readonly now: () => number;
  private isAgents: boolean = false;
  private isHeld: boolean = false;
  private isDoubted: boolean = false;
  private isReached: boolean = true;
  private isMissable: boolean = false;
  private isUnsure: boolean = false;
  private hasAsked: boolean = false;
  private change: number = 0;
  private notedAt: number = Number.NEGATIVE_INFINITY;
  private isRefused: boolean = false;
  private isWaiting: boolean = false;
  private pointer: WebViewPoint | null = null;
  private address: string | null = null;
  private link: WebViewLink | null = null;
  private told: WebViewLink | null = null;
  private turn: number = 0;
  private naming: number = 0;
  private isWatchedValue: boolean = false;

  public constructor(tell: (link: WebViewLink | null) => void, findAsync: (address: string, isFocusCounted: boolean) => Promise<boolean> | undefined,
    reachAsync: (address: string) => Promise<unknown> | undefined, waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>, now: () => number) {
    this.tell = tell;
    this.findAsync = findAsync;
    this.reachAsync = reachAsync;
    this.waitAsync = waitAsync;
    this.now = now;
  }

  public get isWatched(): boolean {
    return this.isWatchedValue;
  }

  public follow(isWatched: boolean): void {
    this.isWatchedValue = isWatched;
    this.forget();
    this.isReached = true;
    this.pointer = null;
    this.told = null;
    if (isWatched)
      this.tell(null);
  }

  public note(address: string): void {
    if (!this.isWatched)
      return;
    const now = this.now();
    const noted = address === String.empty ? null : address;
    this.turn += 1;
    this.isMissable = (noted !== this.address || this.isMissable) && (!this.isReached || now - this.notedAt < Resources.linkQuickLimit);
    this.isUnsure = this.isMissable;
    this.hasAsked = false;
    this.change += 1;
    this.isReached = false;
    setImmediate(change => void this.hearPageAsync(address, change), this.change);
    this.naming += 1;
    this.notedAt = now;
    this.address = noted;
    this.isRefused = false;
    this.isHeld ||= this.isAgents;
    this.link = this.isAgents ? null : this.read();
    this.update();
  }

  public noteAgent(): void {
    this.turn += 1;
    this.naming += 1;
    this.isAgents = true;
    this.isHeld = true;
  }

  public notePerson(pointer: WebViewPoint | null): void {
    this.turn += 1;
    this.isAgents = false;
    this.pointer = pointer ?? this.pointer;
    this.link = this.read();
    this.isDoubted ||= this.isHeld;
    this.isUnsure ||= this.isMissable;
    this.update();
  }

  public notePress(): void {
    if (this.isHeld)
      this.keepTold();
    this.turn += 1;
    this.isAgents = false;
    this.isHeld = false;
  }

  public noteDocument(isMainFrame: boolean): void {
    this.turn += 1;
    if (isMainFrame) {
      this.isHeld = false;
      this.isReached = true;
      this.forget();
    }
    else
      this.isDoubted = true;
    this.update();
  }

  public leave(): void {
    this.isHeld = false;
    this.pointer = null;
    this.end();
  }

  public end(): void {
    this.forget();
    this.update();
  }

  private get isTold(): boolean {
    return Object.isNull(this.link) ? Object.isNull(this.told) : this.link.isSameAs(this.told);
  }

  private get isSettled(): boolean {
    return this.isTold && (Object.isNull(this.link) || !this.isDoubted && !this.isUnsure);
  }

  private read(): WebViewLink | null {
    return Object.isNull(this.address) ? null : new WebViewLink(this.address, this.pointer);
  }

  private forget(): void {
    this.turn += 1;
    this.naming += 1;
    this.address = null;
    this.isDoubted = false;
    this.isMissable = false;
    this.isUnsure = false;
    this.isRefused = false;
    this.link = null;
  }

  private keepTold(): void {
    this.address = !Object.isNull(this.told) && this.link?.address === this.told.address ? this.address : null;
    this.isRefused = false;
  }

  private update(): void {
    if (this.isWaiting || this.isSettled)
      return;
    this.isWaiting = true;
    void this.waitAsync(this.isRefused || this.isUnsure && this.hasAsked ? Resources.linkRepeatInterval : Resources.linkAddressInterval, new AbortController().signal).then(() => this.sendAsync());
  }

  private async sendAsync(): Promise<void> {
    const asked = this.link;
    if (!Object.isNull(asked) && (this.isHeld || this.isDoubted || this.isUnsure)) {
      const turn = this.turn;
      const naming = this.naming;
      const isHeld = this.isHeld;
      const isDoubted = this.isDoubted;
      this.isDoubted = false;
      this.isUnsure = false;
      this.hasAsked = true;
      const isThere = await this.askAsync(asked.address, !isHeld);
      if (isHeld || isDoubted ? turn !== this.turn : naming !== this.naming) {
        this.isDoubted ||= isDoubted;
        this.isWaiting = false;
        this.update();
        return;
      }
      this.isRefused = !isThere && isHeld;
      if (!isThere && !isHeld)
        this.forget();
      if (!isThere)
        this.link = null;
    }
    this.isWaiting = false;
    if (!this.isTold) {
      this.told = this.link;
      this.tell(this.told?.cut() ?? null);
    }
    this.update();
  }

  private async hearPageAsync(address: string, change: number): Promise<void> {
    if (change !== this.change)
      return;
    try {
      await this.reachAsync(address);
    }
    catch {
      return;
    }
    this.isReached ||= change === this.change;
  }

  private async askAsync(address: string, isFocusCounted: boolean): Promise<boolean> {
    const limit = new AbortController();
    const late = this.waitAsync(Resources.linkAnswerLimit, limit.signal).then(() => false, () => false);
    const isThere = await Promise.race([this.findAsync(address, isFocusCounted), late]);
    limit.abort();
    return isThere === true;
  }
}
