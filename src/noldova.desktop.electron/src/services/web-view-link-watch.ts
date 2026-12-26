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
  private readonly waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  private isAgents: boolean = false;
  private isHeld: boolean = false;
  private isDoubted: boolean = false;
  private isRefused: boolean = false;
  private isWaiting: boolean = false;
  private pointer: WebViewPoint | null = null;
  private address: string | null = null;
  private link: WebViewLink | null = null;
  private told: WebViewLink | null = null;
  private turn: number = 0;
  private isWatchedValue: boolean = false;

  public constructor(tell: (link: WebViewLink | null) => void, findAsync: (address: string, isFocusCounted: boolean) => Promise<boolean> | undefined,
    waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>) {
    this.tell = tell;
    this.findAsync = findAsync;
    this.waitAsync = waitAsync;
  }

  public get isWatched(): boolean {
    return this.isWatchedValue;
  }

  public follow(isWatched: boolean): void {
    this.isWatchedValue = isWatched;
    this.forget();
    this.pointer = null;
    this.told = null;
    if (isWatched)
      this.tell(null);
  }

  public note(address: string): void {
    if (!this.isWatched)
      return;
    this.turn += 1;
    this.address = address === String.empty ? null : address;
    this.isRefused = false;
    this.isHeld ||= this.isAgents;
    this.link = this.isAgents ? null : this.read();
    this.update();
  }

  public noteAgent(): void {
    this.turn += 1;
    this.isAgents = true;
    this.isHeld = true;
  }

  public notePerson(pointer: WebViewPoint | null): void {
    this.turn += 1;
    this.isAgents = false;
    this.pointer = pointer ?? this.pointer;
    this.link = this.read();
    this.isDoubted ||= this.isHeld;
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
    return this.isTold && (Object.isNull(this.link) || !this.isDoubted);
  }

  private read(): WebViewLink | null {
    return Object.isNull(this.address) ? null : new WebViewLink(this.address, this.pointer);
  }

  private forget(): void {
    this.turn += 1;
    this.address = null;
    this.isDoubted = false;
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
    void this.waitAsync(this.isRefused ? Resources.linkRepeatInterval : Resources.linkAddressInterval, new AbortController().signal).then(() => this.sendAsync());
  }

  private async sendAsync(): Promise<void> {
    const asked = this.link;
    if (!Object.isNull(asked) && (this.isHeld || this.isDoubted)) {
      const turn = this.turn;
      const isHeld = this.isHeld;
      const isDoubted = this.isDoubted;
      this.isDoubted = false;
      const isThere = await this.askAsync(asked.address, !isHeld);
      if (turn !== this.turn) {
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

  private async askAsync(address: string, isFocusCounted: boolean): Promise<boolean> {
    const limit = new AbortController();
    const late = this.waitAsync(Resources.linkAnswerLimit, limit.signal).then(() => false, () => false);
    const isThere = await Promise.race([this.findAsync(address, isFocusCounted), late]);
    limit.abort();
    return isThere === true;
  }
}
