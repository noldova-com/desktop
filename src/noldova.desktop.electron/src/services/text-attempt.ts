/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";

import "@noldova/context.core";

import type { KeptModuleText } from "../models/kept-module-text.js";

export class TextAttempt {
  private readonly send: (requestId: string) => boolean;
  private copies: ReadonlyMap<string, readonly KeptModuleText[]> = new Map();
  private copied: ReadonlySet<string> = new Set();
  private accepted: ReadonlySet<string> = new Set();
  private requestId: string | null = null;
  private isAnswered: boolean = false;
  private isRefused: boolean = false;
  private hasChanged: boolean = false;
  private waiting: PromiseWithResolvers<void> | undefined;
  private timer: NodeJS.Timeout | undefined;

  public constructor(send: (requestId: string) => boolean) {
    this.send = send;
    this.waiting = undefined;
    this.timer = undefined;
  }

  public get isWaiting(): boolean {
    return !Object.isUndefined(this.waiting);
  }

  public get isSettled(): boolean {
    return !Object.isNull(this.requestId) && !this.isWaiting;
  }

  public get isDue(): boolean {
    return Object.isNull(this.requestId) || this.hasChanged;
  }

  public listKept(drafts: readonly string[]): readonly KeptModuleText[] {
    return this.countsCopies ? drafts.flatMap(t => this.copies.get(t) ?? []) : [];
  }

  public listLost(drafts: readonly string[]): readonly string[] {
    const lost = this.countsCopies ? drafts.filter(t => !this.copied.has(t)) : drafts;
    return lost.length === 0 && this.isRefused ? drafts : lost;
  }

  public listUnaccepted(drafts: readonly string[]): readonly string[] {
    return this.listLost(drafts).filter(t => !this.accepted.has(t));
  }

  public accept(drafts: readonly string[]): void {
    this.accepted = new Set(drafts);
  }

  public keep(copies: ReadonlyMap<string, readonly KeptModuleText[]>, copied: ReadonlySet<string>): void {
    this.copies = copies;
    this.copied = copied;
  }

  public forget(moduleId: string, key: string): void {
    this.copies = new Map([...this.copies].map(([draft, texts]) => [draft, texts.filter(t => !t.isFor(moduleId, key))]));
  }

  public askAsync(limit: number): Promise<void> {
    const requestId = randomUUID();
    const waiting = this.waiting ?? Promise.withResolvers<void>();
    clearTimeout(this.timer);
    this.requestId = requestId;
    this.isAnswered = false;
    this.isRefused = false;
    this.hasChanged = false;
    this.waiting = waiting;
    this.timer = setTimeout(() => this.settle(), limit);
    if (!this.send(requestId))
      this.settle();
    return waiting.promise;
  }

  public answer(requestId: unknown, isKept: boolean): boolean {
    if (Object.isNull(this.requestId) || requestId !== this.requestId)
      return false;
    if (Object.isUndefined(this.waiting))
      this.noteChange();
    else {
      this.isAnswered = true;
      this.isRefused = !isKept;
      this.settle();
    }
    return true;
  }

  public noteChange(): void {
    this.hasChanged ||= this.isSettled;
  }

  public end(): void {
    this.requestId = null;
    this.settle();
  }

  private get countsCopies(): boolean {
    return Object.isNull(this.requestId) || this.isAnswered;
  }

  private settle(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.waiting?.resolve();
    this.waiting = undefined;
  }
}
