/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class WindowRowSegment {
  public readonly groupId: number;
  public readonly start: number | null;
  public readonly end: number | null;

  public constructor(groupId: number, start: number | null, end: number | null) {
    this.groupId = groupId;
    this.start = start;
    this.end = end;
  }
}
