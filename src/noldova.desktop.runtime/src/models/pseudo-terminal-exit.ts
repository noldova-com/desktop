/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { constants } from "node:os";

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";

import type { IPseudoTerminalExit } from "../interfaces/i-pseudo-terminal-exit.js";
import { Resources } from "../resources.js";

export class PseudoTerminalExit {
  public readonly code: number | null;
  public readonly signal: NodeJS.Signals | null;

  public constructor(code: number | null, signal: NodeJS.Signals | null) {
    if (!Object.isNull(code) && !Object.isNull(signal))
      throw new ArgumentException(Resources.pseudoTerminalExitInvalid, Resources.codeParameterName);
    this.code = code;
    this.signal = signal;
  }

  public get isClean(): boolean {
    return this.code === 0;
  }

  public static from(exit: IPseudoTerminalExit): PseudoTerminalExit {
    const signal = Object.entries(constants.signals).find(([, number]) => number === exit.signal)?.[0];
    if (!Object.isUndefined(signal) && PseudoTerminalExit.isSignal(signal))
      return new PseudoTerminalExit(null, signal);
    return new PseudoTerminalExit(Number.isInteger(exit.exitCode) ? Number(exit.exitCode) : null, null);
  }

  private static isSignal(name: string): name is NodeJS.Signals {
    return Object.hasOwn(constants.signals, name);
  }
}
