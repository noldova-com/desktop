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
  private shownLoader: string | null = null;
  private last: number | null | undefined;

  public get newest(): number {
    return this.count;
  }

  public get shown(): number | null | undefined {
    return Object.isNull(this.shownLoader) ? undefined : this.starts.get(this.shownLoader);
  }

  public get shownLast(): number | null | undefined {
    return Object.isNull(this.shownLoader) ? this.last : this.shown;
  }

  public get missesPage(): boolean {
    return this.starts.size > 0 && Object.isNull(this.shownLoader) && Object.isNull(this.committing);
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

  public noteFound(loader: string): boolean {
    if (!this.missesPage || !this.starts.has(loader))
      return false;
    this.show(loader);
    return true;
  }

  public noteShown(): void {
    if (!Object.isNull(this.committing))
      this.show(this.committing);
  }

  public lose(): void {
    this.last = this.shownLast;
    this.shownLoader = null;
    this.committing = null;
    this.expected = null;
  }

  public resume(load: number | null | undefined): void {
    this.last = load;
  }

  public leave(): void {
    this.lose();
    this.starts.clear();
  }

  private show(loader: string): void {
    this.committing = null;
    this.shownLoader = loader;
    if (!this.starts.has(loader))
      return;
    for (const earlier of this.starts.keys()) {
      if (earlier === loader)
        return;
      this.starts.delete(earlier);
    }
  }
}
