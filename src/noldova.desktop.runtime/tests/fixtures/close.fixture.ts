/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DatabaseSync } from "node:sqlite";

export class CloseFixture implements Disposable {
  private readonly close: typeof DatabaseSync.prototype.close = DatabaseSync.prototype.close;
  private readonly levels: Map<string, string> = new Map();

  public constructor() {
    const close = this.close;
    const levels = this.levels;
    DatabaseSync.prototype.close = function (this: DatabaseSync): void {
      const synchronous = this.prepare("PRAGMA synchronous").get()?.["synchronous"];
      const fullFlush = this.prepare("PRAGMA checkpoint_fullfsync").get()?.["checkpoint_fullfsync"];
      levels.set(String(this.location()), `${String(synchronous)} ${String(fullFlush)}`);
      close.call(this);
    };
  }

  public read(file: string): string | undefined {
    for (const [location, level] of this.levels)
      if (location.endsWith(file))
        return level;
    return undefined;
  }

  public [Symbol.dispose](): void {
    DatabaseSync.prototype.close = this.close;
  }
}
