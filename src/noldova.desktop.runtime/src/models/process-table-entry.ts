/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Resources } from "../resources.js";

export class ProcessTableEntry {
  public readonly processId: number;
  public readonly parentId: number;
  public readonly groupId: number | null;
  public readonly started: number;
  public readonly earliest: number;
  public readonly latest: number;
  public readonly executable: string | null;
  public readonly terminal: number;
  public readonly isZombie: boolean;
  public readonly subsystem: number | null;

  public constructor(processId: number, parentId: number, groupId: number | null, started: number, earliest: number, latest: number, executable: string | null,
    terminal: number = 0, isZombie: boolean = false, subsystem: number | null = null) {
    this.processId = processId;
    this.parentId = parentId;
    this.groupId = groupId;
    this.started = started;
    this.earliest = earliest;
    this.latest = latest;
    this.executable = executable;
    this.terminal = terminal;
    this.isZombie = isZombie;
    this.subsystem = subsystem;
  }

  public get isReachingItsConsole(): boolean {
    return this.subsystem === Resources.windowsConsoleSubsystem && this.terminal === this.parentId;
  }
}
