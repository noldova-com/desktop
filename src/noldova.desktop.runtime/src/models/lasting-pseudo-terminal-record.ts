/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { PseudoTerminalExit } from "./pseudo-terminal-exit.js";

export class LastingPseudoTerminalRecord {
  public readonly key: string;
  public readonly program: string;
  public readonly processId: number;
  public readonly started: Date;
  public readonly columns: number;
  public readonly rows: number;
  public readonly exit: PseudoTerminalExit | null;
  public readonly isEnding: boolean;

  public constructor(key: string, program: string, processId: number, started: Date, columns: number, rows: number, exit: PseudoTerminalExit | null,
    isEnding: boolean = false) {
    this.key = key;
    this.program = program;
    this.processId = processId;
    this.started = started;
    this.columns = columns;
    this.rows = rows;
    this.exit = exit;
    this.isEnding = isEnding;
  }
}
