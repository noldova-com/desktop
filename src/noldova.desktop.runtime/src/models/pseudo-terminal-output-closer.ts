/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IPseudoTerminalHandle } from "../interfaces/i-pseudo-terminal-handle.js";
import { Resources } from "../resources.js";

export class PseudoTerminalOutputCloser {
  private readonly handle: IPseudoTerminalHandle;
  private readonly quietMilliseconds: number;
  private readonly report: (message: string) => void;

  public constructor(handle: IPseudoTerminalHandle, quietMilliseconds: number, report: (message: string) => void) {
    this.handle = handle;
    this.quietMilliseconds = quietMilliseconds;
    this.report = report;
  }

  public closeOnceQuiet(): void {
    const quiet = setTimeout(() => this.close(quiet), this.quietMilliseconds);
    this.handle.onData(() => quiet.refresh());
    this.handle.onExit(() => clearTimeout(quiet));
  }

  private close(quiet: NodeJS.Timeout): void {
    const handle = this.handle;
    const socket: unknown = Resources.pseudoTerminalOutputSocket in handle ? handle[Resources.pseudoTerminalOutputSocket] : undefined;
    if (PseudoTerminalOutputCloser.isPaused(socket)) {
      quiet.refresh();
      return;
    }
    const close: unknown = Object.isObject(socket) && Resources.pseudoTerminalOutputClose in socket ? socket[Resources.pseudoTerminalOutputClose] : undefined;
    if (PseudoTerminalOutputCloser.isCall(close))
      close.call(socket);
    else
      this.report(Resources.formatPseudoTerminalMemberMissing(Resources.pseudoTerminalOutputSocket, Resources.pseudoTerminalOutputClose));
  }

  private static isPaused(socket: unknown): boolean {
    const read: unknown = Object.isObject(socket) && Resources.pseudoTerminalOutputPaused in socket ? socket[Resources.pseudoTerminalOutputPaused] : undefined;
    return PseudoTerminalOutputCloser.isCall(read) && read.call(socket) === true;
  }

  private static isCall(value: unknown): value is () => unknown {
    return Object.isFunction(value);
  }
}
