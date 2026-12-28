/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

export class WebViewLoads {
  private readonly starts: Map<string, number | null | undefined> = new Map();
  private count: number = 0;
  private call: { readonly load: number | null | undefined; isNamed: boolean } | null = null;
  private expected: number | null = null;
  private committing: string | null = null;
  private document: number | null | undefined;
  private isHeard: boolean = false;
  private isFound: boolean = false;
  private isLooking: boolean = true;

  public get newest(): number {
    return this.count;
  }

  public get shown(): number | null | undefined {
    return this.document;
  }

  public take(): number {
    this.count += 1;
    return this.count;
  }

  public run(load: number | null | undefined, start: () => void): boolean {
    const call = { load, isNamed: false };
    this.expected = null;
    this.call = call;
    try {
      start();
    }
    finally {
      this.call = null;
    }
    return call.isNamed;
  }

  public expectReload(load: number | null): void {
    this.expected = load;
  }

  public noteStart(loader: string, isReload: boolean): void {
    if (Object.isNull(this.call))
      this.starts.set(loader, isReload ? this.expected : null);
    else {
      this.starts.set(loader, this.call.load);
      this.call.isNamed = true;
    }
    this.expected = null;
  }

  public noteCommit(loader: string): void {
    this.committing = loader;
  }

  public noteDocument(): void {
    if (!Object.isNull(this.committing))
      this.show(this.committing);
    else if (!this.isFound)
      this.forget();
    this.isFound = false;
  }

  public noteFailure(): void {
    if (!Object.isNull(this.committing) || this.isLooking)
      this.noteDocument();
  }

  public noteStop(): void {
    if (!Object.isNull(this.committing) || this.isLooking)
      return;
    for (const earlier of [...this.starts.keys()].slice(0, -1))
      this.starts.delete(earlier);
  }

  public hear(): boolean {
    this.isLooking = this.starts.size > 0 && !this.isHeard && Object.isNull(this.committing);
    return this.isLooking;
  }

  public noteFound(loader: string | null): boolean {
    const isFound = this.isLooking && !this.isHeard && Object.isNull(this.committing) && !Object.isNull(loader) && this.starts.has(loader);
    this.isLooking = false;
    if (isFound)
      this.show(loader);
    this.isFound = isFound;
    return isFound;
  }

  public lose(): void {
    this.committing = null;
    this.expected = null;
    this.isHeard = false;
    this.isFound = false;
    this.isLooking = true;
  }

  public leave(): void {
    this.lose();
    this.forget();
    this.starts.clear();
  }

  private forget(): void {
    this.document = undefined;
    this.isHeard = false;
  }

  private show(loader: string): void {
    this.committing = null;
    this.document = this.starts.get(loader);
    this.isHeard = true;
    if (!this.starts.has(loader))
      return;
    for (const earlier of this.starts.keys()) {
      this.starts.delete(earlier);
      if (earlier === loader)
        return;
    }
  }
}
