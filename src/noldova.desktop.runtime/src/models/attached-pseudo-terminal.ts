/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { PseudoTerminal } from "./pseudo-terminal.js";

export class AttachedPseudoTerminal {
  public readonly terminal: PseudoTerminal;
  public readonly replay: string;
  public readonly isTruncated: boolean;

  public constructor(terminal: PseudoTerminal, replay: string, isTruncated: boolean) {
    this.terminal = terminal;
    this.replay = replay;
    this.isTruncated = isTruncated;
  }
}
