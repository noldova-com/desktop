/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mock } from "node:test";

import { FolderChanges } from "@noldova/desktop.runtime";

export class FolderWatchFixture implements Disposable {
  private readonly restore: () => void;
  private readonly changes: (() => void)[] = [];
  private readonly failures: ((error: unknown) => void)[] = [];

  public readonly platforms: string[] = [];
  public closed: number = 0;

  public constructor(folder: string) {
    const follow = FolderChanges.follow.bind(FolderChanges);
    const following = mock.method(FolderChanges, "follow", (target: string, onChange: () => void, onFail: (error: unknown) => void, platform: string): Disposable => {
      const followed = follow(target, onChange, onFail, platform);
      if (target !== folder)
        return followed;
      this.platforms.push(platform);
      this.changes.push(onChange);
      this.failures.push(onFail);
      return {
        [Symbol.dispose]: () => {
          followed[Symbol.dispose]();
          this.closed++;
        }
      };
    });
    this.restore = () => following.mock.restore();
  }

  public get count(): number {
    return this.changes.length;
  }

  public change(times: number = 1): void {
    for (const change of this.changes)
      for (let time = 0; time < times; time++)
        change();
  }

  public fail(message: string): void {
    for (const fail of this.failures)
      fail(new Error(message));
  }

  public [Symbol.dispose](): void {
    this.restore();
  }
}
