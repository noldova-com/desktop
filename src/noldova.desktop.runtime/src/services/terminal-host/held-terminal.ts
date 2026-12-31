/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Event } from "@noldova/desktop.protocol";

import { PseudoTerminalStopOutcome } from "../../enums/pseudo-terminal-stop-outcome.js";
import type { IPseudoTerminalExit } from "../../interfaces/i-pseudo-terminal-exit.js";
import type { IPseudoTerminalHandle } from "../../interfaces/i-pseudo-terminal-handle.js";
import { HeldTerminalAttachment } from "../../models/held-terminal-attachment.js";
import { HeldTerminalEnd } from "../../models/held-terminal-end.js";
import { HeldTerminalExit } from "../../models/held-terminal-exit.js";
import { HeldTerminalMethods } from "../../models/held-terminal-methods.js";
import type { HeldTerminalName } from "../../models/held-terminal-name.js";
import { HeldTerminalRecord } from "../../models/held-terminal-record.js";
import { HeldTerminalOutput } from "../../models/held-terminal-output.js";
import { TerminalLauncher } from "../process/terminal-launcher.js";
import { PseudoTerminalOutputCloser } from "../../models/pseudo-terminal-output-closer.js";
import { Resources } from "../../resources.js";
import { OutputRing } from "./output-ring.js";

export class HeldTerminal {
  private readonly handle: IPseudoTerminalHandle;
  private readonly ring: OutputRing = new OutputRing();
  private readonly send: (event: Event, connection: number) => boolean;
  private readonly answersQueries: boolean;
  private readonly ended: PromiseWithResolvers<void> = Promise.withResolvers<void>();
  private readonly released: PromiseWithResolvers<void> = Promise.withResolvers<void>();
  private attached: number | null;
  private isPaused: boolean = false;
  private columns: number;
  private rows: number;
  private exit: HeldTerminalEnd | null = null;
  private sequence: number = 0;

  public readonly name: HeldTerminalName;
  public readonly program: string;
  public readonly started: Date;
  public readonly libraryFolder: string;
  public isEnding: boolean = false;
  public stopOutcome: PseudoTerminalStopOutcome = PseudoTerminalStopOutcome.MayStillRun;

  public constructor(name: HeldTerminalName, program: string, handle: IPseudoTerminalHandle, columns: number, rows: number, libraryFolder: string,
    platform: string, attached: number, started: Date, send: (event: Event, connection: number) => boolean) {
    this.name = name;
    this.program = program;
    this.handle = handle;
    this.columns = columns;
    this.rows = rows;
    this.libraryFolder = libraryFolder;
    this.answersQueries = platform === Resources.windowsPlatform;
    this.attached = attached;
    this.started = started;
    this.send = send;
    TerminalLauncher.keepOutputUntilExit(handle, platform, this.whenReleased);
    handle.onData(t => this.receive(t));
    handle.onExit(t => this.end(t));
  }

  public get isRunning(): boolean {
    return Object.isNull(this.exit);
  }

  public get isClean(): boolean {
    return this.exit?.exitCode === 0;
  }

  public get processId(): number {
    return this.handle.pid;
  }

  public get exited(): Promise<void> {
    return this.ended.promise;
  }

  public get whenReleased(): Promise<void> {
    return this.released.promise;
  }

  public release(): void {
    this.attached = null;
    this.released.resolve();
  }

  public toRecord(): HeldTerminalRecord {
    return new HeldTerminalRecord(this.name.key, this.program, this.handle.pid, this.started, this.columns, this.rows, this.exit, this.isEnding);
  }

  public attach(connection: number): HeldTerminalAttachment {
    const previous = this.attached;
    this.attached = connection;
    if (!Object.isNull(previous) && previous !== connection)
      this.send(new Event(HeldTerminalMethods.detached, this.name.toJson()), previous);
    return new HeldTerminalAttachment(this.toRecord(), this.ring.read(), this.sequence);
  }

  public detach(connection: number): void {
    if (this.attached !== connection)
      return;
    this.attached = null;
    this.resume();
  }

  public write(data: string): void {
    if (this.isRunning)
      this.handle.write(data);
  }

  public resize(columns: number, rows: number): void {
    if (!this.isRunning)
      return;
    this.handle.resize(columns, rows);
    this.columns = columns;
    this.rows = rows;
  }

  public pause(): void {
    if (!this.isRunning || this.isPaused)
      return;
    this.isPaused = true;
    this.handle.pause();
  }

  public resume(): void {
    if (!this.isRunning || !this.isPaused)
      return;
    this.isPaused = false;
    this.handle.resume();
  }

  public kill(signal: string | null): void {
    if (this.isRunning)
      this.handle.kill(signal ?? undefined);
  }

  public closeOutputOnceQuiet(quietMilliseconds: number, report: (message: string) => void): void {
    new PseudoTerminalOutputCloser(this.handle, quietMilliseconds, report).closeOnceQuiet();
  }

  private receive(data: string): void {
    this.ring.append(data);
    this.sequence++;
    if (!Object.isNull(this.attached)
      && this.send(new Event(HeldTerminalMethods.output, new HeldTerminalOutput(this.name, data, this.sequence).toJson()), this.attached))
      return;
    this.attached = null;
    this.resume();
    if (this.answersQueries)
      this.answerQueries(data);
  }

  private answerQueries(data: string): void {
    if (data.includes(Resources.cursorPositionQuery))
      this.handle.write(Resources.cursorPositionAnswer);
    if (Resources.deviceAttributesQueries.some(t => data.includes(t)))
      this.handle.write(Resources.deviceAttributesAnswer);
  }

  private end(exit: IPseudoTerminalExit): void {
    this.exit = HeldTerminalEnd.from(exit);
    if (!Object.isNull(this.attached))
      this.send(new Event(HeldTerminalMethods.exited, new HeldTerminalExit(this.name, this.exit).toJson()), this.attached);
    this.ended.resolve();
    this.release();
  }
}
