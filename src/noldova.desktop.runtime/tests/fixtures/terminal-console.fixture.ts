/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { ConsoleHost } from "../../src/models/console-host.js";
import type { ProcessEnding } from "../../src/models/process-ending.js";
import { ProcessRecord } from "../../src/models/process-record.js";
import { ProcessSettings } from "../../src/models/process-settings.js";
import { RunningProcess } from "../../src/models/running-process.js";
import { ProcessClock } from "../../src/services/process/process-clock.js";
import { WindowsProcessEnder } from "../../src/services/process/windows-process-ender.js";
import { WindowsProcessKiller } from "../../src/services/process/windows-process-killer.js";
import { WindowsProcessTableReader } from "../../src/services/process/windows-process-table.reader.js";
import { MissingEndingException } from "../exceptions/missing-ending.exception.js";
import { SimulatedProcessesFixture } from "./simulated-processes.fixture.js";
import { VirtualTimeFixture } from "./virtual-time.fixture.js";
import { WindowsProcessApiFixture } from "./windows-process-api.fixture.js";

export class TerminalConsoleFixture implements Disposable {
  public static readonly SHELL: number = 900_901;
  public static readonly HOST: number = 900_902;
  public static readonly ENDED_PARENT: number = 900_903;
  public static readonly PROGRAM: number = 900_904;
  public static readonly WINDOWED: number = 900_905;
  public static readonly OTHER_HOST: number = 900_906;
  public static readonly OTHER_WINDOW: number = 900_907;
  public static readonly DETACHED: number = 900_908;
  public static readonly EARLIER: number = 900_909;
  public static readonly LAUNCHED: number = 900_910;
  public static readonly LATE: number = 900_911;
  public static readonly STARTING: number = 900_912;
  public static readonly UNKNOWN: number = 900_913;
  public static readonly WINDOWED_PROGRAM: number = 2;
  public static readonly CONSOLE_PROGRAM: number = 3;
  public static readonly GRACE: number = 300;
  public static readonly SEEN_STEP: number = 20;
  private static readonly STEP: number = 100;
  private static readonly EXECUTABLE: string = "C:\\Tools\\tool.exe";

  private readonly simulated: SimulatedProcessesFixture = new SimulatedProcessesFixture();
  private readonly parents: Map<number, number> = new Map();
  private readonly starts: Map<number, number> = new Map();
  private readonly requested: number = ProcessClock.create("win32").now() - 10_000;

  public readonly windows: WindowsProcessApiFixture = new WindowsProcessApiFixture();
  public endsShellFirst: boolean = false;
  public keepsShell: boolean = false;
  public holdsExit: boolean = false;
  public grace: number = TerminalConsoleFixture.GRACE;
  public releasedAt: number | null = null;
  public waited: number = 0;
  public onClose: () => void = () => undefined;
  public onListing: (count: number) => void = () => undefined;

  public constructor() {
    this.windows.rest = () => {
      this.onListing(this.windows.listings);
      return this.format();
    };
    this.add(TerminalConsoleFixture.HOST, null, 0);
    this.add(TerminalConsoleFixture.SHELL, TerminalConsoleFixture.HOST, 1);
  }

  public get signals(): string {
    return this.simulated.signals.join(",");
  }

  public add(processId: number, consoleHost: number | null, step: number, parentId: number = TerminalConsoleFixture.ENDED_PARENT, subsystem: number | null = null): void {
    this.simulated.add(processId, 0);
    this.parents.set(processId, parentId);
    this.starts.set(processId, this.requested + step * TerminalConsoleFixture.STEP);
    if (Object.isNull(consoleHost))
      this.windows.consoleHosts.delete(processId);
    else
      this.windows.consoleHosts.set(processId, consoleHost);
    if (Object.isNull(subsystem))
      this.windows.subsystems.delete(processId);
    else
      this.windows.subsystems.set(processId, subsystem);
  }

  public remove(processId: number): void {
    this.simulated.remove(processId);
    this.starts.delete(processId);
  }

  public findConsoleHost(holdsDescendants: boolean): ConsoleHost | null {
    const clock = ProcessClock.create("win32");
    const reader = new WindowsProcessTableReader(this.windows, clock);
    const ender = new WindowsProcessEnder(this.windows, reader, new WindowsProcessKiller(this.windows, reader), new ProcessSettings(TerminalConsoleFixture.GRACE, 600), clock);
    const record = new ProcessRecord(1, "notes", TerminalConsoleFixture.SHELL, "tool", TerminalConsoleFixture.EXECUTABLE, clock.boot, this.requested, this.requested + 1_000,
      this.requested + 1_000, clock.offset());
    this.windows.listProcesses();
    ender.adopt(record.processId, holdsDescendants);
    ender.claim(record);
    if (this.endsShellFirst)
      this.remove(TerminalConsoleFixture.SHELL);
    return ender.findConsoleHost(record);
  }

  public async cleanUpAsync(isTerminal: boolean | null = true, knowsHost: boolean = true, hostStep: number = 0): Promise<ProcessEnding> {
    using _time = new VirtualTimeFixture();
    const clock = ProcessClock.create("win32");
    const reader = new WindowsProcessTableReader(this.windows, clock);
    const ender = new WindowsProcessEnder(this.windows, reader, new WindowsProcessKiller(this.windows, reader), new ProcessSettings(TerminalConsoleFixture.GRACE, 600), clock);
    if (!this.keepsShell)
      this.remove(TerminalConsoleFixture.SHELL);
    const host = knowsHost ? new ConsoleHost(TerminalConsoleFixture.HOST, this.requested + hostStep * TerminalConsoleFixture.STEP) : null;
    const [ending] = await ender.endLeftoversAsync([new ProcessRecord(1, "notes", TerminalConsoleFixture.SHELL, "tool", TerminalConsoleFixture.EXECUTABLE, clock.boot,
      this.requested, this.requested + 1_000, this.requested + TerminalConsoleFixture.SEEN_STEP * TerminalConsoleFixture.STEP, clock.offset(), isTerminal, host)]);
    if (Object.isUndefined(ending))
      throw new MissingEndingException();
    return ending;
  }

  public async stopAsync(holdsDescendants: boolean = false): Promise<ProcessEnding> {
    using time = new VirtualTimeFixture();
    const clock = ProcessClock.create("win32");
    const reader = new WindowsProcessTableReader(this.windows, clock);
    const ender = new WindowsProcessEnder(this.windows, reader, new WindowsProcessKiller(this.windows, reader), new ProcessSettings(this.grace, 600), clock);
    const record = new ProcessRecord(1, "notes", TerminalConsoleFixture.SHELL, "cmd", "C:\\Windows\\System32\\cmd.exe", clock.boot, this.requested, this.requested + 1_000,
      this.requested + 1_000, clock.offset());
    const exited = Promise.withResolvers<number>();
    this.windows.listProcesses();
    this.windows.listings = 0;
    ender.adopt(record.processId, holdsDescendants);
    ender.claim(record);
    if (this.endsShellFirst)
      this.remove(TerminalConsoleFixture.SHELL);
    const [ending] = await ender.stopAsync([new RunningProcess(record, new Date(), exited.promise, "SIGHUP", () => {
      if (this.keepsShell)
        return;
      this.remove(TerminalConsoleFixture.SHELL);
      this.onClose();
      if (!this.holdsExit)
        exited.resolve(clock.now());
    }, () => {
      this.releasedAt = time.elapsed;
      exited.resolve(clock.now());
    })], []);
    this.waited = time.elapsed;
    if (Object.isUndefined(ending))
      throw new MissingEndingException();
    return ending;
  }

  public [Symbol.dispose](): void {
    this.simulated[Symbol.dispose]();
  }

  private format(): string {
    return [...this.starts].map(([processId, started]) => `${processId}\t${this.parents.get(processId)}\t${started}\t${TerminalConsoleFixture.EXECUTABLE}`).join("\n");
  }
}
