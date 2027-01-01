/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonValue } from "@noldova/context.json";
import type { QualifiedName } from "@noldova/desktop.protocol";

import type { IPseudoTerminalExit } from "../../interfaces/i-pseudo-terminal-exit.js";
import type { IPseudoTerminalHandle } from "../../interfaces/i-pseudo-terminal-handle.js";
import type { IPseudoTerminalSubscription } from "../../interfaces/i-pseudo-terminal-subscription.js";
import { HeldTerminalMethods } from "../../models/held-terminal-methods.js";
import type { HeldTerminalName } from "../../models/held-terminal-name.js";
import type { HeldTerminalOutput } from "../../models/held-terminal-output.js";
import { HeldTerminalSignal } from "../../models/held-terminal-signal.js";
import { HeldTerminalSize } from "../../models/held-terminal-size.js";
import { HeldTerminalText } from "../../models/held-terminal-text.js";

export class RemoteTerminalHandle implements IPseudoTerminalHandle {
  private readonly send: (method: QualifiedName, payload: JsonValue) => void;
  private readonly dataListeners: Set<(data: string) => void> = new Set();
  private readonly exitListeners: Set<(exit: IPseudoTerminalExit) => void> = new Set();
  private readonly detachedValue: PromiseWithResolvers<void> = Promise.withResolvers<void>();
  private readonly pending: HeldTerminalOutput[] = [];
  private readonly early: string[] = [];
  private processId: number = 0;
  private after: number | null = null;
  private exit: IPseudoTerminalExit | null = null;
  private isDetached: boolean = false;

  public readonly name: HeldTerminalName;
  public hostId: string | null = null;

  public constructor(name: HeldTerminalName, send: (method: QualifiedName, payload: JsonValue) => void) {
    this.name = name;
    this.send = send;
  }

  public get pid(): number {
    return this.processId;
  }

  public get detached(): Promise<void> {
    return this.detachedValue.promise;
  }

  public get isOpen(): boolean {
    return !this.isDetached && Object.isNull(this.exit);
  }

  public onData(listener: (data: string) => void): IPseudoTerminalSubscription {
    this.dataListeners.add(listener);
    for (const data of this.early.splice(0))
      listener(data);
    return { dispose: () => this.dataListeners.delete(listener) };
  }

  public onExit(listener: (exit: IPseudoTerminalExit) => void): IPseudoTerminalSubscription {
    this.exitListeners.add(listener);
    if (!Object.isNull(this.exit) && !Object.isNull(this.after))
      listener(this.exit);
    return { dispose: () => this.exitListeners.delete(listener) };
  }

  public open(processId: number, after: number, hostId: string | null = null): void {
    this.hostId = hostId;
    this.processId = processId;
    this.after = after;
    for (const output of this.pending.splice(0))
      this.receive(output);
    if (!Object.isNull(this.exit))
      this.emitExit(this.exit);
  }

  public write(data: string): void {
    this.call(HeldTerminalMethods.write, () => new HeldTerminalText(this.name, data).toJson());
  }

  public resize(columns: number, rows: number): void {
    this.call(HeldTerminalMethods.resize, () => new HeldTerminalSize(this.name, columns, rows).toJson());
  }

  public pause(): void {
    this.call(HeldTerminalMethods.pause, () => this.name.toJson());
  }

  public resume(): void {
    this.call(HeldTerminalMethods.resume, () => this.name.toJson());
  }

  public kill(signal?: string): void {
    this.call(HeldTerminalMethods.kill, () => new HeldTerminalSignal(this.name, signal ?? null).toJson());
  }

  public receive(output: HeldTerminalOutput): void {
    if (this.isDetached)
      return;
    if (Object.isNull(this.after)) {
      this.pending.push(output);
      return;
    }
    if (output.sequence <= this.after)
      return;
    if (this.dataListeners.size === 0) {
      this.early.push(output.data);
      return;
    }
    for (const listener of [...this.dataListeners])
      listener(output.data);
  }

  public end(exit: IPseudoTerminalExit): void {
    if (!this.isOpen)
      return;
    this.exit = exit;
    if (!Object.isNull(this.after))
      this.emitExit(exit);
  }

  public detach(): void {
    if (!this.isOpen)
      return;
    this.isDetached = true;
    this.detachedValue.resolve();
  }

  private emitExit(exit: IPseudoTerminalExit): void {
    for (const listener of [...this.exitListeners])
      listener(exit);
  }

  private call(method: QualifiedName, payload: () => JsonValue): void {
    if (this.isOpen)
      this.send(method, payload());
  }
}
