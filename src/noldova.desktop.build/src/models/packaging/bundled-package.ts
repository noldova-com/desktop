/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class BundledPackage {
  public readonly name: string;
  public readonly before: number;
  public readonly after: number;
  public readonly reason: string | null;

  public constructor(name: string, before: number, after: number, reason: string | null = null) {
    this.name = name;
    this.before = before;
    this.after = after;
    this.reason = reason;
  }
}
