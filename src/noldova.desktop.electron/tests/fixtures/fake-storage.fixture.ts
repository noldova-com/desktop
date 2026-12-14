/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class FakeStorage {
  public readonly items: Map<string, string>;
  public readonly reads: string[] = [];
  public failure: Error | null = null;

  public constructor(items: Iterable<readonly [string, string]> = []) {
    this.items = new Map(items);
  }

  public static moved(): FakeStorage {
    return new FakeStorage([["desktop.fileOriginStorageMoved", "true"]]);
  }

  public getItem(key: string): string | null {
    this.reads.push(key);
    return this.items.get(key) ?? null;
  }

  public setItem(key: string, value: string): void {
    if (this.failure !== null)
      throw this.failure;
    this.items.set(key, value);
  }
}
