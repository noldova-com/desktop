/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class OpenedProcess {
  public readonly processId: number;
  public readonly handle: bigint;
  public readonly created: bigint;

  public constructor(processId: number, handle: bigint, created: bigint) {
    this.processId = processId;
    this.handle = handle;
    this.created = created;
  }
}
