/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { addAbortListener, once } from "node:events";
import { realpathSync } from "node:fs";
import path from "node:path";
import type { Writable } from "node:stream";
import { setTimeout as delay } from "node:timers/promises";
import { inspect } from "node:util";

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";
import { ProgramStatusList, UpdateProcess } from "@noldova/desktop.protocol";

import { LeftProgramEnd } from "../../enums/left-program-end.js";
import { PseudoTerminalStopOutcome } from "../../enums/pseudo-terminal-stop-outcome.js";
import { ModuleStoppingException } from "../../exceptions/module-stopping.exception.js";
import { ProcessStartException } from "../../exceptions/process-start.exception.js";
import { ProcessStartFailedException } from "../../exceptions/process-start-failed.exception.js";
import { PseudoTerminalNotFoundException } from "../../exceptions/pseudo-terminal-not-found.exception.js";
import { PseudoTerminalBatchRefusedException } from "../../exceptions/pseudo-terminal-batch-refused.exception.js";
import { PseudoTerminalCommandLineBatchRefusedException } from "../../exceptions/pseudo-terminal-command-line-batch-refused.exception.js";
import { PseudoTerminalCommandLineRefusedException } from "../../exceptions/pseudo-terminal-command-line-refused.exception.js";
import { PseudoTerminalCommandLineWithArgumentsException } from "../../exceptions/pseudo-terminal-command-line-with-arguments.exception.js";
import { UpdatePreparingException } from "../../exceptions/update-preparing.exception.js";
import { VerbatimBatchRefusedException } from "../../exceptions/verbatim-batch-refused.exception.js";
import { WorkingFolderChangedException } from "../../exceptions/working-folder-changed.exception.js";
import type { IPosixProcessTableApi } from "../../interfaces/i-posix-process-table-api.js";
import type { IProcessEnder } from "../../interfaces/i-process-ender.js";
import type { IPseudoTerminalHandle } from "../../interfaces/i-pseudo-terminal-handle.js";
import type { IPseudoTerminalSubscription } from "../../interfaces/i-pseudo-terminal-subscription.js";
import type { ITerminalHostConnector } from "../../interfaces/i-terminal-host-connector.js";
import type { IWindowsProcessApi } from "../../interfaces/i-windows-process-api.js";
import { AttachedPseudoTerminal } from "../../models/attached-pseudo-terminal.js";
import type { ForegroundProcess } from "../../models/foreground-process.js";
import { HeldTerminalName } from "../../models/held-terminal-name.js";
import { HeldTerminalStart } from "../../models/held-terminal-start.js";
import { KeptProgram } from "../../models/kept-program.js";
import { LastingPseudoTerminalHost } from "../../models/lasting-pseudo-terminal-host.js";
import type { LastingPseudoTerminalOptions } from "../../models/lasting-pseudo-terminal-options.js";
import { LastingPseudoTerminals } from "../../models/lasting-pseudo-terminals.js";
import type { HeldTerminalRecord } from "../../models/held-terminal-record.js";
import { LastingPseudoTerminalRecord } from "../../models/lasting-pseudo-terminal-record.js";
import { LeftProgram } from "../../models/left-program.js";
import { OwnedProcess } from "../../models/owned-process.js";
import { ProcessEnding } from "../../models/process-ending.js";
import { ProcessEndingText } from "../../models/process-ending-text.js";
import { ProcessExit } from "../../models/process-exit.js";
import type { ProcessLaunch } from "../../models/process-launch.js";
import type { ProcessRecord } from "../../models/process-record.js";
import type { ProcessRequest } from "../../models/process-request.js";
import { PseudoTerminal } from "../../models/pseudo-terminal.js";
import { PseudoTerminalConsole } from "../../models/pseudo-terminal-console.js";
import { TerminalLauncher } from "./terminal-launcher.js";
import { PseudoTerminalExit } from "../../models/pseudo-terminal-exit.js";
import { PseudoTerminalOutputCloser } from "../../models/pseudo-terminal-output-closer.js";
import type { PseudoTerminalRequest } from "../../models/pseudo-terminal-request.js";
import { ProcessSettings } from "../../models/process-settings.js";
import { Registration } from "../../models/registration.js";
import { RunningProcess } from "../../models/running-process.js";
import { RunningProgram } from "../../models/running-program.js";
import { SecretInputVault } from "../../models/secret-input-vault.js";
import { WatchedPseudoTerminalHandle } from "../../models/watched-pseudo-terminal-handle.js";
import { Resources } from "../../resources.js";
import type { ShellDatabase } from "../database/shell-database.js";
import { CurrentEnvironment } from "../environment/current-environment.js";
import { HeldTerminalLink } from "../terminal-host/held-terminal-link.js";
import type { RemoteTerminalHandle } from "../terminal-host/remote-terminal-handle.js";
import { CommandPromptFolderReader } from "./command-prompt-folder.reader.js";
import { ForegroundProcessGroupReader } from "./foreground-process-group.reader.js";
import { ProcessClock } from "./process-clock.js";
import { ProcessEnderFactory } from "./process-ender-factory.js";
import { PosixProcessApi } from "./posix-process-api.js";
import { ProcessEnvironment } from "./process-environment.js";
import { ProcessRecordStore } from "./process-record-store.js";
import { ProcessSignals } from "./process-signals.js";
import { ProgramLaunchResolver } from "./program-launch-resolver.js";
import { ProgramLocator } from "./program-locator.js";
import { WindowsForegroundReader } from "./windows-foreground.reader.js";
import { WindowsProcessApi } from "./windows-process-api.js";

export class ProcessSupervisor {
  private readonly platform: string;
  private readonly environment: NodeJS.ProcessEnv;
  private readonly records: ProcessRecordStore;
  private readonly locator: ProgramLocator;
  private readonly resolver: ProgramLaunchResolver;
  private readonly clock: ProcessClock;
  private readonly ender: IProcessEnder;
  private readonly diagnostics: Writable;
  private readonly seenMilliseconds: number;
  private readonly endMilliseconds: number;
  private readonly followMilliseconds: number;
  private readonly terminalWatchMilliseconds: number;
  private readonly terminalReportMilliseconds: number;
  private readonly currentEnvironment: CurrentEnvironment;
  private readonly readForegroundGroupAsync: (processId: number, started: Date) => Promise<number | null>;
  private readonly readForegroundAsync: (processId: number, started: Date) => Promise<ForegroundProcess | null>;
  private readonly readFolderAsync: (processId: number, started: Date) => Promise<string | null>;
  private readonly lasting: HeldTerminalLink | null;
  private readonly running: Map<OwnedProcess | PseudoTerminal, RunningProcess> = new Map();
  private readonly outcomes: WeakMap<OwnedProcess | PseudoTerminal, PseudoTerminalStopOutcome> = new WeakMap();
  private readonly kept: Map<KeptProgram, Date> = new Map();
  private readonly followed: Set<KeptProgram> = new Set();
  private readonly pending: Map<Promise<void>, string> = new Map();
  private readonly stopping: Set<string> = new Set();
  private readonly listeners: Set<() => void> = new Set();
  private isStopping: boolean = false;
  private isFollowing: boolean = false;
  private sequence: number = 0;
  private isPaused: boolean = false;
  private seeing: NodeJS.Timeout | undefined;

  public constructor(
    database: ShellDatabase,
    platform: string,
    environment: NodeJS.ProcessEnv,
    posix: IPosixProcessTableApi,
    diagnostics: Writable,
    windows: IWindowsProcessApi,
    settings: ProcessSettings = new ProcessSettings(),
    clock: ProcessClock = ProcessClock.create(process.platform),
    terminalHost: ITerminalHostConnector | null = null) {
    this.platform = platform;
    this.environment = environment;
    this.records = new ProcessRecordStore(database, database.shellSaves, (t, u) => this.reportUnsaved(t, u));
    this.locator = new ProgramLocator(platform);
    this.resolver = new ProgramLaunchResolver(platform, environment);
    this.clock = clock;
    this.ender = ProcessEnderFactory.create(platform, posix, windows, settings, clock);
    this.diagnostics = diagnostics;
    this.seenMilliseconds = settings.seenMilliseconds;
    this.endMilliseconds = settings.endMilliseconds;
    this.followMilliseconds = settings.followMilliseconds;
    this.terminalWatchMilliseconds = settings.terminalWatchMilliseconds;
    this.terminalReportMilliseconds = settings.terminalReportMilliseconds;
    this.currentEnvironment = CurrentEnvironment.create(platform, environment, diagnostics);
    const foregroundGroups = new ForegroundProcessGroupReader(platform);
    this.readForegroundGroupAsync = (t, u) => foregroundGroups.readAsync(t, u);
    const windowsForeground = WindowsForegroundReader.create();
    this.readForegroundAsync = (t, u) => platform === Resources.windowsPlatform ? windowsForeground.readAsync(t, u) : foregroundGroups.readProcessAsync(t, u);
    const folders = CommandPromptFolderReader.create(platform, environment);
    this.readFolderAsync = (t, u) => folders.readAsync(t, u);
    this.lasting = Object.isNull(terminalHost) ? null : new HeldTerminalLink(terminalHost, diagnostics);
  }

  public static create(
    database: ShellDatabase,
    platform: string,
    environment: NodeJS.ProcessEnv,
    diagnostics: Writable,
    settings: ProcessSettings = new ProcessSettings(),
    clock: ProcessClock = ProcessClock.create(process.platform),
    terminalHost: ITerminalHostConnector | null = null): ProcessSupervisor {
    return new ProcessSupervisor(database, platform, environment, PosixProcessApi.create(platform), diagnostics, WindowsProcessApi.create(), settings, clock,
      terminalHost);
  }

  public get programs(): readonly RunningProgram[] {
    return [
      ...[...this.running.values()].map(t => new RunningProgram(t.record.moduleId, t.record.program, t.record.processId, t.started, false)),
      ...[...this.kept].map(([kept, started]) => new RunningProgram(kept.record.moduleId, kept.record.program, kept.record.processId, started, true))
    ];
  }

  public get status(): ProgramStatusList {
    return new ProgramStatusList(this.programs.map(t => t.toStatus()), this.sequence);
  }

  public onChanged(listener: () => void): Registration {
    const entry = (): void => listener();
    this.listeners.add(entry);
    return new Registration(() => this.listeners.delete(entry));
  }

  public get updateProcesses(): readonly UpdateProcess[] {
    return [...this.running.values(), ...this.kept.keys()].map(t => new UpdateProcess(t.record.processId, t.record.requested, t.record.started, Resources.programRole, path.basename(t.record.program)));
  }

  public pause(): void {
    this.isPaused = true;
  }

  public resume(): void {
    this.isPaused = false;
  }

  public startAsync(moduleId: string, request: ProcessRequest): Promise<OwnedProcess> {
    const starting = this.launchAsync(moduleId, request);
    this.track(moduleId, starting.then(() => undefined, () => undefined));
    return starting;
  }

  public startPseudoTerminalAsync(moduleId: string, request: PseudoTerminalRequest): Promise<PseudoTerminal> {
    const pending = Promise.withResolvers<void>();
    const submitted = (): void => pending.resolve();
    const starting = this.launchTerminalAsync(moduleId, request, submitted);
    this.track(moduleId, pending.promise);
    void starting.then(submitted, submitted);
    return starting;
  }

  public async listLastingPseudoTerminalsAsync(moduleId: string): Promise<LastingPseudoTerminalRecord[]> {
    const records = Object.isNull(this.lasting) ? [] : await this.lasting.listAsync(moduleId);
    return records.map(t => ProcessSupervisor.describe(t));
  }

  public async readLastingPseudoTerminalsAsync(moduleId: string): Promise<LastingPseudoTerminals> {
    if (Object.isNull(this.lasting))
      return new LastingPseudoTerminals(null, [], false);
    const list = await this.lasting.readHeldAsync(moduleId);
    const mayOthersRun = await this.lasting.mayOthersRunAsync();
    return Object.isNull(list)
      ? new LastingPseudoTerminals(null, [], mayOthersRun)
      : new LastingPseudoTerminals(new LastingPseudoTerminalHost(list.host.id, list.host.runtimeRuns), list.records.map(t => ProcessSupervisor.describe(t)), mayOthersRun);
  }

  public async readLastingPseudoTerminalHostAsync(): Promise<LastingPseudoTerminalHost | null> {
    const host = await this.lasting?.readHostAsync() ?? null;
    return Object.isNull(host) ? null : new LastingPseudoTerminalHost(host.id, host.runtimeRuns);
  }

  public async attachPseudoTerminalAsync(moduleId: string, key: string, hostId: string | null = null): Promise<AttachedPseudoTerminal> {
    const link = this.requireLink(key);
    const name = new HeldTerminalName(moduleId, key);
    const attach = await link.attachAsync(name, hostId);
    const attachment = attach.attachment;
    const terminal = this.createLasting(link, name, attach.handle, attachment.record.program, attachment.record.started);
    return new AttachedPseudoTerminal(terminal, attachment.replay.text, attachment.replay.isTruncated);
  }

  public async forgetPseudoTerminalAsync(moduleId: string, key: string, hostId: string | null = null): Promise<void> {
    await this.requireLink(key).forgetAsync(new HeldTerminalName(moduleId, key), hostId);
  }

  public async endLastingOfAsync(moduleId: string): Promise<void> {
    const link = this.lasting;
    if (Object.isNull(link))
      return;
    try {
      await this.endEachLastingAsync(link, moduleId);
    }
    catch (error) {
      this.diagnostics.write(Resources.formatLastingEndFailed(inspect(error)));
    }
  }

  public async endLastingExceptAsync(moduleIds: ReadonlySet<string>): Promise<void> {
    const link = this.lasting;
    if (Object.isNull(link))
      return;
    try {
      for (const moduleId of await link.listModulesAsync())
        if (!moduleIds.has(moduleId))
          await this.endEachLastingAsync(link, moduleId);
    }
    catch (error) {
      this.diagnostics.write(Resources.formatLastingEndFailed(inspect(error)));
    }
  }

  public async stopOwnedByAsync(moduleId: string): Promise<void> {
    this.stopping.add(moduleId);
    await Promise.all([...this.pending].filter(([, t]) => t === moduleId).map(([t]) => t));
    await this.endAsync(
      [...this.running.values()].filter(t => t.record.moduleId === moduleId),
      [...this.kept.keys()].filter(t => t.record.moduleId === moduleId));
  }

  public readEnvironmentAsync(): Promise<Readonly<Record<string, string>>> {
    return this.currentEnvironment.readAsync();
  }

  public async readLastingHostProcessIdAsync(): Promise<number | null> {
    return Object.isNull(this.lasting) ? null : await this.lasting.readHostProcessIdAsync();
  }

  public async stopAllAsync(endsLasting: boolean = false): Promise<void> {
    this.isStopping = true;
    this.currentEnvironment.end();
    await Promise.all(this.pending.keys());
    await Promise.all([this.endAsync([...this.running.values()], [...this.kept.keys()]), endsLasting ? this.endAllLastingAsync() : undefined]);
    await this.lasting?.closeAsync();
  }

  public saveRecordsAsync(): Promise<void> {
    return this.records.saveOwedAsync();
  }

  public async cleanUpAsync(): Promise<void> {
    const records = this.records.readAll();
    for (const record of records.filter(t => !this.clock.isSameBoot(t.boot)))
      this.records.remove(record);
    const stepped = records.filter(t => this.clock.isSameBoot(t.boot) && this.clock.hasStepped(t.clockOffset));
    for (const record of stepped) {
      this.write(record, Resources.clockStepped);
      this.records.remove(record);
    }
    const current = records.filter(t => this.clock.isSameBoot(t.boot) && !stepped.includes(t));
    if (current.length === 0)
      return;
    try {
      for (const ending of await this.ender.endLeftoversAsync(current))
        this.finish(ending, Resources.formatLeftoversEnded(ending.forced));
    }
    catch (error) {
      for (const record of current)
        this.report(record, error);
    }
  }

  private async launchAsync(moduleId: string, request: ProcessRequest): Promise<OwnedProcess> {
    this.checkStart(moduleId, request.program, request.signal);
    const secret = SecretInputVault.takeFrom(request, this.platform);
    const environment = ProcessEnvironment.create(this.platform, this.environment, request);
    const program = await this.locator.locateAsync(request.program, environment);
    if (request.isVerbatim && this.platform === Resources.windowsPlatform && Resources.batchExtensions.includes(path.extname(program).toLowerCase()))
      throw new VerbatimBatchRefusedException(program);
    const launch = await this.resolver.resolveAsync(program, request.arguments, environment, request.isVerbatim);
    this.checkStart(moduleId, request.program, request.signal);
    const folder = ProcessSupervisor.folderOf(request);
    const requested = this.clock.now();
    const child = this.spawn(program, launch, folder, environment.values, !Object.isNull(secret));
    const created = this.clock.now();
    this.adopt(child.pid);
    const ending = new Promise<readonly [ProcessExit, number]>(resolve =>
      child.once(Resources.exitEvent, (code: number | null, signal: NodeJS.Signals | null) => resolve([new ProcessExit(code, signal), this.clock.now()])));
    const exited = ending.then(([t]) => t);
    try {
      await once(child, Resources.spawnEvent);
    }
    catch (error) {
      throw new ProcessStartFailedException(program, new ExceptionOptions(error));
    }

    const started = new Date();
    const record = this.records.add(moduleId, Number(child.pid), program, launch.executable, this.clock.boot, requested, created, this.clock.offset(), false);
    this.claim(record);
    const left = Promise.withResolvers<LeftProgram | null>();
    const owned = new OwnedProcess(child, program, started, exited, t => this.stopAsync(t), left.promise);
    child.stdin.on(Resources.errorEvent, (error: Error) => this.report(record, error));
    const askToEnd = (): void => {
      if (this.platform === Resources.windowsPlatform && !child.stdin.writableEnded)
        child.stdin.end();
    };
    this.running.set(owned, new RunningProcess(record, started, ending.then(([, t]) => t), Resources.terminateSignal, askToEnd));
    this.watch();
    this.publish();
    if (!Object.isUndefined(request.signal)) {
      const listener = addAbortListener(request.signal, () => void owned.stopAsync());
      void exited.then(() => listener[Symbol.dispose]());
    }
    void ending.then(([t, u]) => this.track(moduleId, this.handleExitAsync(owned, record, started, t.isClean, u).then(v => left.resolve(Object.isNull(v) ? null : this.leaveAsync(v)))));
    if (Object.isNull(secret))
      return owned;
    const stream = child.stdio[Resources.secretInputDescriptor];
    const isWanted = !this.isStopping && !this.stopping.has(moduleId) && (Object.isUndefined(request.signal) || !request.signal.aborted);
    try {
      SecretInputVault.deliver(secret, stream, isWanted, (error: Error) => this.report(record, error));
    }
    catch (error) {
      SecretInputVault.close(stream);
      await this.stopAsync(owned);
      throw new ProcessStartFailedException(program, new ExceptionOptions(error));
    }
    return owned;
  }

  private async launchTerminalAsync(moduleId: string, request: PseudoTerminalRequest, submitted: () => void): Promise<PseudoTerminal> {
    const signal = Object.isNull(request.lasting) ? request.signal : undefined;
    this.checkStart(moduleId, request.program, signal);
    this.checkCommandLine(request);
    const environment = ProcessEnvironment.whole(this.platform, request.environment);
    const program = await this.locator.locateAsync(request.program, environment);
    if (!Object.isUndefined(request.commandLine) && Resources.batchExtensions.includes(path.extname(program).toLowerCase()))
      throw new PseudoTerminalCommandLineBatchRefusedException(program);
    const launch = await this.resolver.resolveAsync(program, request.arguments, environment);
    if (launch.isVerbatim)
      throw new PseudoTerminalBatchRefusedException(program);
    this.checkStart(moduleId, request.program, signal);
    if (!Object.isNull(request.lasting))
      return this.launchLastingAsync(moduleId, program, launch, request, request.lasting, submitted);
    const requested = this.clock.now();
    const library = this.spawnTerminal(program, launch, request);
    const handle = new WatchedPseudoTerminalHandle(library, this.terminalWatchMilliseconds, this.terminalReportMilliseconds, () => this.readExitCodeAsync(moduleId, program, library.pid));
    const terminal = new PseudoTerminal(handle, program, new Date(), t => this.stopTerminalAsync(t), this.readForegroundGroupAsync, this.readForegroundAsync,
      null, undefined, this.readFolderAsync, t => this.outcomes.get(t) ?? PseudoTerminalStopOutcome.MayStillRun);
    TerminalLauncher.keepOutputUntilExit(library, this.platform, terminal.exited);
    const terminalConsole = new PseudoTerminalConsole(library, this.platform);
    const exitTime = terminal.exited.then(() => this.clock.now());
    await ProcessSupervisor.waitForProcessAsync(handle, terminal, request.signal);
    const created = this.clock.now();
    if (handle.pid <= 0) {
      this.abandon(moduleId, program, handle, terminal, terminalConsole);
      request.signal?.throwIfAborted();
      throw new ProcessStartFailedException(program);
    }
    this.ender.adopt(handle.pid, false);
    if (this.platform !== Resources.windowsPlatform)
      handle.watch(t => this.diagnostics.write(Resources.formatProcessDiagnostic(moduleId, program, handle.pid, t)));
    const record = this.records.add(moduleId, handle.pid, program, launch.executable, this.clock.boot, requested, created, this.clock.offset(), true);
    this.claim(record);
    const output = new PseudoTerminalOutputCloser(library, this.terminalReportMilliseconds,
      t => this.diagnostics.write(Resources.formatProcessDiagnostic(moduleId, program, handle.pid, t)));
    const askToEnd = (): void => {
      terminal.resume();
      handle.watchClosely();
      if (this.platform === Resources.windowsPlatform)
        this.closeConsole(terminalConsole, record);
    };
    this.running.set(terminal, new RunningProcess(record, terminal.started, exitTime, Resources.hangupSignal, askToEnd, () => output.closeOnceQuiet()));
    this.watch();
    this.publish();
    if (!Object.isUndefined(request.signal)) {
      const listener = addAbortListener(request.signal, () => void terminal.stopAsync());
      void terminal.exited.then(() => listener[Symbol.dispose]());
    }
    void terminal.exited.then(t => {
      const exitedAt = this.clock.now();
      this.releaseConsole(terminalConsole, record);
      this.track(moduleId, this.handleExitAsync(terminal, record, terminal.started, t.isClean, exitedAt).then(() => undefined));
    });
    return terminal;
  }

  private async launchLastingAsync(moduleId: string, program: string, launch: ProcessLaunch, request: PseudoTerminalRequest,
    lasting: LastingPseudoTerminalOptions, submitted: () => void): Promise<PseudoTerminal> {
    const link = this.lasting;
    if (Object.isNull(link))
      throw new ProcessStartFailedException(program);
    const name = new HeldTerminalName(moduleId, lasting.key);
    let handle: RemoteTerminalHandle;
    try {
      handle = await link.startAsync(new HeldTerminalStart(name, lasting.libraryUrl, launch.executable, [...launch.arguments], request.commandLine ?? null,
        request.columns, request.rows, request.workingFolder, request.environment, request.inheritsCursor), () => {
        this.checkStart(moduleId, request.program, undefined);
        submitted();
      });
    }
    catch (error) {
      if (error instanceof ProcessStartException)
        throw error;
      throw new ProcessStartFailedException(program, new ExceptionOptions(error));
    }
    return this.createLasting(link, name, handle, program, new Date());
  }

  private createLasting(link: HeldTerminalLink, name: HeldTerminalName, handle: RemoteTerminalHandle, program: string, started: Date): PseudoTerminal {
    return new PseudoTerminal(handle, program, started, t => this.endLastingAsync(link, handle, t), this.readForegroundGroupAsync, this.readForegroundAsync,
      name.key, handle.detached, this.readFolderAsync, t => this.outcomes.get(t) ?? PseudoTerminalStopOutcome.MayStillRun);
  }

  private async endAllLastingAsync(): Promise<void> {
    try {
      await this.lasting?.endAllAsync();
    }
    catch (error) {
      this.diagnostics.write(Resources.formatLastingEndFailed(inspect(error)));
    }
  }

  private async endEachLastingAsync(link: HeldTerminalLink, moduleId: string): Promise<void> {
    const list = await link.readHeldAsync(moduleId);
    for (const record of list?.records ?? [])
      try {
        await link.forgetAsync(new HeldTerminalName(moduleId, record.key), list?.host.id);
      }
      catch (error) {
        if (!(error instanceof PseudoTerminalNotFoundException))
          this.diagnostics.write(Resources.formatLastingEndFailed(inspect(error)));
      }
  }

  private static describe(record: HeldTerminalRecord): LastingPseudoTerminalRecord {
    return new LastingPseudoTerminalRecord(record.key, record.program, record.processId, record.started, record.columns, record.rows,
      Object.isNull(record.exit) ? null : PseudoTerminalExit.from(record.exit), record.isEnding);
  }

  private requireLink(key: string): HeldTerminalLink {
    if (Object.isNull(this.lasting))
      throw new PseudoTerminalNotFoundException(key);
    return this.lasting;
  }

  private async endLastingAsync(link: HeldTerminalLink, handle: RemoteTerminalHandle, terminal: PseudoTerminal): Promise<boolean> {
    try {
      this.outcomes.set(terminal, await link.forgetAsync(handle.name, handle.hostId));
    }
    catch (error) {
      if (error instanceof PseudoTerminalNotFoundException)
        return terminal.hasExited;
      throw error;
    }
    return true;
  }

  private static folderOf(request: ProcessRequest): string {
    const expected = request.expectedFolder;
    if (Object.isNullOrUndefined(expected))
      return request.workingFolder;
    const actual = ProcessSupervisor.realFolderOf(request);
    if (actual !== expected)
      throw new WorkingFolderChangedException(request.program, request.workingFolder, expected, actual);
    return expected;
  }

  private static realFolderOf(request: ProcessRequest): string {
    try {
      return realpathSync.native(request.workingFolder);
    }
    catch (error) {
      throw new ProcessStartFailedException(request.program, new ExceptionOptions(error));
    }
  }

  private checkStart(moduleId: string, program: string, signal: AbortSignal | undefined): void {
    if (this.isStopping || this.stopping.has(moduleId))
      throw new ModuleStoppingException(moduleId, program);
    if (this.isPaused)
      throw new UpdatePreparingException(moduleId, program);
    signal?.throwIfAborted();
  }

  private checkCommandLine(request: PseudoTerminalRequest): void {
    if (Object.isUndefined(request.commandLine))
      return;
    if (this.platform !== Resources.windowsPlatform)
      throw new PseudoTerminalCommandLineRefusedException(request.program);
    if (request.arguments.length > 0)
      throw new PseudoTerminalCommandLineWithArgumentsException(request.program);
  }

  private spawnTerminal(program: string, launch: ProcessLaunch, request: PseudoTerminalRequest): IPseudoTerminalHandle {
    try {
      return TerminalLauncher.spawn(request.library, launch.executable, request.commandLine ?? [...launch.arguments], {
        name: Resources.terminalName,
        cols: request.columns,
        rows: request.rows,
        cwd: request.workingFolder,
        env: { ...request.environment },
        useConptyDll: true,
        conptyInheritCursor: request.inheritsCursor
      }, this.platform, text => this.diagnostics.write(Resources.formatFailureLine(text)));
    }
    catch (error) {
      throw new ProcessStartFailedException(program, new ExceptionOptions(error));
    }
  }

  private static waitForProcessAsync(handle: IPseudoTerminalHandle, terminal: PseudoTerminal, signal: AbortSignal | undefined): Promise<void> {
    if (handle.pid > 0)
      return Promise.resolve();
    let output: IPseudoTerminalSubscription | undefined;
    let aborted: Disposable | undefined;
    const started = new Promise<void>(resolve => {
      output = handle.onData(() => {
        if (handle.pid > 0)
          resolve();
      });
      void terminal.exited.then(() => resolve());
      if (!Object.isUndefined(signal))
        aborted = addAbortListener(signal, () => resolve());
    });
    return started.finally(() => {
      output?.dispose();
      aborted?.[Symbol.dispose]();
    });
  }

  private abandon(moduleId: string, program: string, handle: IPseudoTerminalHandle, terminal: PseudoTerminal, terminalConsole: PseudoTerminalConsole): void {
    const report = (error: unknown): void => {
      this.diagnostics.write(Resources.formatProcessDiagnostic(moduleId, program, handle.pid, Resources.formatTerminalNotAbandoned(inspect(error))));
    };
    void Promise.resolve()
      .then(() => this.platform === Resources.windowsPlatform ? terminalConsole.close() : handle.kill(Resources.killSignal))
      .catch(report)
      .then(() => terminal.exited)
      .then(() => terminalConsole.stopOutputWorkerAsync())
      .catch(report);
  }

  private async readExitCodeAsync(moduleId: string, program: string, processId: number): Promise<number | undefined> {
    if (processId <= 0)
      return undefined;
    try {
      return await this.ender.readExitCodeAsync(processId);
    }
    catch (error) {
      this.diagnostics.write(Resources.formatProcessDiagnostic(moduleId, program, processId, Resources.formatExitCodeUnread(inspect(error))));
      return undefined;
    }
  }

  private closeConsole(terminalConsole: PseudoTerminalConsole, record: ProcessRecord): void {
    try {
      terminalConsole.close();
    }
    catch (error) {
      this.report(record, error);
    }
  }

  private releaseConsole(terminalConsole: PseudoTerminalConsole, record: ProcessRecord): void {
    if (this.platform === Resources.windowsPlatform)
      this.closeConsole(terminalConsole, record);
    terminalConsole.stopOutputWorkerAsync().catch((error: unknown) => this.report(record, error));
  }

  private async stopTerminalAsync(terminal: PseudoTerminal): Promise<boolean> {
    const running = this.running.get(terminal);
    if (Object.isUndefined(running))
      return true;
    const stop = this.endAsync([running], []);
    this.track(running.record.moduleId, stop.then(() => undefined));
    const endings = await stop;
    if (!Object.isNull(endings))
      this.outcomes.set(terminal, ProcessEnding.outcomeOf(endings));
    return !Object.isNull(endings) && endings.every(t => t.forced.length === 0 && Object.isUndefined(t.failure));
  }

  private spawn(program: string, launch: ProcessLaunch, workingFolder: string, environment: NodeJS.ProcessEnv,
    hasSecretInput: boolean): ChildProcessWithoutNullStreams {
    try {
      return spawn(launch.executable, [...launch.arguments], {
        cwd: workingFolder,
        env: environment,
        stdio: hasSecretInput ? [...Resources.secretInputPipes] : Resources.pipedOutput,
        windowsHide: true,
        detached: this.platform !== Resources.windowsPlatform,
        argv0: launch.programArgument,
        windowsVerbatimArguments: launch.isVerbatim
      });
    }
    catch (error) {
      throw new ProcessStartFailedException(program, new ExceptionOptions(error));
    }
  }

  private stopAsync(owned: OwnedProcess): Promise<void> {
    const running = this.running.get(owned);
    if (Object.isUndefined(running))
      return Promise.resolve();
    const stop = this.endAsync([running], []).then(() => undefined);
    this.track(running.record.moduleId, stop);
    return stop;
  }

  private async handleExitAsync(owned: OwnedProcess | PseudoTerminal, record: ProcessRecord, started: Date, isClean: boolean,
    exited: number): Promise<KeptProgram | null> {
    if (!this.running.delete(owned))
      return null;
    this.watch();
    let left: KeptProgram | null = null;
    try {
      const ended = await this.ender.endAfterExitAsync(record, isClean, exited);
      if (ended instanceof KeptProgram) {
        this.kept.set(ended, started);
        left = ended.members.length > 0 ? ended : null;
        this.outcomes.set(owned, Object.isNull(left) ? PseudoTerminalStopOutcome.Ended : PseudoTerminalStopOutcome.MayStillRun);
        void this.releaseAsync(ended);
      }
      else {
        this.outcomes.set(owned, ProcessEnding.outcomeOf(ended));
        this.finishAll(ended);
      }
    }
    catch (error) {
      this.outcomes.set(owned, PseudoTerminalStopOutcome.MayStillRun);
      this.kept.set(new KeptProgram(record, []), started);
      this.report(record, error);
    }
    this.publish();
    return left;
  }

  private async leaveAsync(kept: KeptProgram): Promise<LeftProgram | null> {
    if (this.platform === Resources.windowsPlatform && await ProcessSignals.waitForAsync(kept.ended, Resources.processSettleMilliseconds) === LeftProgramEnd.Ended)
      return null;
    this.follow(kept);
    return new LeftProgram(kept.ended, () => this.stopLeftAsync(kept));
  }

  private follow(kept: KeptProgram): void {
    this.followed.add(kept);
    if (this.isFollowing)
      return;
    this.isFollowing = true;
    void this.followAllAsync();
  }

  private async followAllAsync(): Promise<void> {
    let unread: readonly ProcessRecord[] = [];
    while (this.followed.size > 0) {
      await delay(this.followMilliseconds, undefined, { ref: false });
      for (const kept of [...this.followed].filter(t => !this.kept.has(t)))
        this.followed.delete(kept);
      const followed = [...this.followed];
      const endings = await this.ender.followAsync(followed);
      const failed = endings.filter(t => !Object.isUndefined(t.failure));
      for (const ending of failed.filter(t => !unread.includes(t.record)))
        this.report(ending.record, ending.failure);
      unread = failed.map(t => t.record);
      for (const kept of followed.filter(t => endings.some(u => u.record === t.record) && !unread.includes(t.record)))
        this.finishKept(kept, endings);
    }
    this.isFollowing = false;
  }

  private stopLeftAsync(kept: KeptProgram): Promise<readonly number[]> {
    const stop = this.endLeftAsync(kept);
    this.track(kept.record.moduleId, stop.then(() => undefined));
    return stop;
  }

  private async endLeftAsync(kept: KeptProgram): Promise<readonly number[]> {
    if (!this.kept.has(kept))
      return await ProcessSupervisor.leftOfAsync(kept);
    try {
      const endings = await this.ender.stopKeptAsync(kept);
      const failed = endings.filter(t => !Object.isUndefined(t.failure));
      const remaining = endings.flatMap(t => t.remaining);
      for (const ending of failed)
        this.report(kept.record, ending.failure);
      if (failed.length > 0)
        return kept.members.map(t => t.processId);
      if (remaining.length > 0) {
        this.write(kept.record, Resources.formatProcessesRemaining(remaining));
        return remaining;
      }
      this.finishKept(kept, endings);
      return await ProcessSupervisor.leftOfAsync(kept);
    }
    catch (error) {
      this.report(kept.record, error);
      return kept.members.map(t => t.processId);
    }
  }

  private static async leftOfAsync(kept: KeptProgram): Promise<readonly number[]> {
    await kept.ended;
    return kept.left;
  }

  private static settle(kept: KeptProgram, endings: readonly ProcessEnding[]): void {
    const own = endings.filter(t => t.record === kept.record);
    const isUnsure = own.length === 0 || own.some(t => !Object.isUndefined(t.failure));
    const left = isUnsure ? kept.members.map(t => t.processId) : own.flatMap(t => [...t.remaining, ...t.left]);
    kept.finish(isUnsure || left.length > 0 ? LeftProgramEnd.Lost : LeftProgramEnd.Ended, left);
  }

  private finishKept(kept: KeptProgram, endings: readonly ProcessEnding[]): void {
    if (!this.kept.delete(kept))
      return;
    this.finishAll(endings.filter(t => t.record === kept.record));
    ProcessSupervisor.settle(kept, endings);
    this.publish();
  }

  private async releaseAsync(kept: KeptProgram): Promise<void> {
    try {
      const endings = await this.ender.releaseKeptAsync(kept);
      if (!Object.isNull(endings))
        this.finishKept(kept, endings);
    }
    catch (error) {
      this.report(kept.record, error);
    }
  }

  private async endAsync(running: readonly RunningProcess[], kept: readonly KeptProgram[]): Promise<readonly ProcessEnding[] | null> {
    if (running.length === 0 && kept.length === 0)
      return [];
    for (const [key] of [...this.running].filter(([, t]) => running.includes(t)))
      this.running.delete(key);
    this.watch();
    for (const item of kept)
      this.kept.delete(item);
    this.publish();
    let endings: readonly ProcessEnding[] = [];
    try {
      endings = await this.ender.stopAsync(running, kept);
      this.finishAll(endings);
      return endings;
    }
    catch (error) {
      for (const record of [...running, ...kept].map(t => t.record))
        this.report(record, error);
      return null;
    }
    finally {
      for (const item of kept)
        ProcessSupervisor.settle(item, endings);
      await Promise.all(running.map(t => ProcessSignals.waitForAsync(t.exitTime, this.endMilliseconds)));
    }
  }

  private publish(): void {
    this.sequence++;
    for (const listener of [...this.listeners])
      listener();
  }

  private watch(): void {
    if (this.running.size > 0 || this.records.isOwed) {
      this.seeing ??= setInterval(() => this.markSeen(), this.seenMilliseconds).unref();
      return;
    }
    clearInterval(this.seeing);
    this.seeing = undefined;
  }

  private markSeen(): void {
    this.watch();
    this.records.markSeen([...this.running.values()].map(t => t.record), this.clock.now(), this.clock.offset(), t => this.ender.findConsoleHost(t));
  }

  private reportUnsaved(reason: string, isFirst: boolean): void {
    this.watch();
    if (isFirst)
      this.diagnostics.write(Resources.formatProcessRecordsNotSaved(reason));
  }

  private finishAll(endings: readonly ProcessEnding[]): void {
    for (const ending of endings)
      this.finish(ending, Resources.formatProcessesForced(ending.forced));
  }

  private finish(ending: ProcessEnding, forced: string): void {
    if (Object.isUndefined(ending.failure))
      this.records.remove(ending.record);
    for (const text of ProcessEndingText.list(ending, forced))
      this.write(ending.record, text);
  }

  private adopt(processId: number | undefined): void {
    if (!Object.isUndefined(processId))
      this.ender.adopt(processId, true);
  }

  private claim(record: ProcessRecord): void {
    try {
      this.ender.claim(record);
    }
    catch (error) {
      this.report(record, error);
    }
  }

  private report(record: ProcessRecord, error: unknown): void {
    this.write(record, inspect(error));
  }

  private write(record: ProcessRecord, text: string): void {
    this.diagnostics.write(Resources.formatProcessDiagnostic(record.moduleId, record.program, record.processId, text));
  }

  private track(moduleId: string, work: Promise<void>): void {
    this.pending.set(work, moduleId);
    void work.finally(() => this.pending.delete(work));
  }
}
