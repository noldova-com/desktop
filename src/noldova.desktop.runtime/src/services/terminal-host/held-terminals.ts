/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";
import { inspect } from "node:util";

import "@noldova/context.core";
import { JsonReader, type JsonValue } from "@noldova/context.json";
import { type Event, Failure, FailureCode, type QualifiedName, WireContract } from "@noldova/desktop.protocol";

import { MethodFailureException } from "../../exceptions/method-failure.exception.js";
import type { ILibraryCopies } from "../../interfaces/i-library-copies.js";
import type { IPseudoTerminalHandle } from "../../interfaces/i-pseudo-terminal-handle.js";
import type { IPseudoTerminalSubscription } from "../../interfaces/i-pseudo-terminal-subscription.js";
import type { HeldTerminalAttachment } from "../../models/held-terminal-attachment.js";
import { HeldTerminalMethods } from "../../models/held-terminal-methods.js";
import { HeldTerminalName } from "../../models/held-terminal-name.js";
import type { HeldTerminalRecord } from "../../models/held-terminal-record.js";
import { HeldTerminalSignal } from "../../models/held-terminal-signal.js";
import { HeldTerminalSize } from "../../models/held-terminal-size.js";
import { HeldTerminalStarted } from "../../models/held-terminal-started.js";
import { HeldTerminalStart } from "../../models/held-terminal-start.js";
import { HeldTerminalTarget } from "../../models/held-terminal-target.js";
import { HeldTerminalText } from "../../models/held-terminal-text.js";
import { TerminalLauncher } from "../process/terminal-launcher.js";
import type { RequestContext } from "../../models/request-context.js";
import { Resources } from "../../resources.js";
import { ProcessSignals } from "../process/process-signals.js";
import type { MethodRegistry } from "../registry/method-registry.js";
import { HeldTerminal } from "./held-terminal.js";
import type { HeldTerminalEnder } from "./held-terminal-ender.js";

export class HeldTerminals {
  private static readonly MODULE_FIELDS: readonly string[] = [Resources.moduleField];

  private readonly copies: ILibraryCopies;
  private readonly platform: string;
  private readonly send: (event: Event, connection: number) => boolean;
  private readonly changed: () => void;
  private readonly terminals: Map<string, Map<string, HeldTerminal>> = new Map();
  private readonly spawning: Map<Promise<void>, string> = new Map();
  private readonly starting: Map<string, PromiseWithResolvers<void>> = new Map();
  private readonly ending: Map<HeldTerminal, Promise<readonly HeldTerminal[]>> = new Map();
  private readonly ender: HeldTerminalEnder;
  private isEnded: boolean = false;

  public readonly hostId: string = randomUUID();

  public constructor(copies: ILibraryCopies, platform: string, send: (event: Event, connection: number) => boolean, changed: () => void,
    ender: HeldTerminalEnder) {
    this.copies = copies;
    this.platform = platform;
    this.send = send;
    this.changed = changed;
    this.ender = ender;
  }

  public get count(): number {
    return [...this.terminals.values()].reduce((t, u) => t + u.size, this.starting.size);
  }

  public register(methods: MethodRegistry): void {
    const handle = (name: QualifiedName, act: (context: RequestContext) => Promise<JsonValue> | JsonValue): void => {
      methods.register(name, { handleAsync: async t => await act(t) });
    };
    handle(HeldTerminalMethods.start, async t =>
      new HeldTerminalStarted(await this.startAsync(HeldTerminalStart.fromJson(t.payload), t.connection), this.hostId).toJson());
    handle(HeldTerminalMethods.list, async t => {
      const records = await this.listAsync(t.payload);
      return records.map(u => u.toJson());
    });
    handle(HeldTerminalMethods.attach, async t => {
      const name = this.readTarget(t.payload);
      await this.waitForSpawnsAsync(name.moduleId);
      return this.attach(name, t.connection).toJson();
    });
    handle(HeldTerminalMethods.detach, t => this.act(HeldTerminalName.fromJson(t.payload), u => u.detach(t.connection)));
    handle(HeldTerminalMethods.write, t => this.write(HeldTerminalText.fromJson(t.payload)));
    handle(HeldTerminalMethods.resize, t => this.resize(HeldTerminalSize.fromJson(t.payload)));
    handle(HeldTerminalMethods.pause, t => this.act(HeldTerminalName.fromJson(t.payload), u => u.pause()));
    handle(HeldTerminalMethods.resume, t => this.act(HeldTerminalName.fromJson(t.payload), u => u.resume()));
    handle(HeldTerminalMethods.kill, t => this.kill(HeldTerminalSignal.fromJson(t.payload)));
    handle(HeldTerminalMethods.forget, async t => await this.forgetAsync(this.readTarget(t.payload)));
    handle(HeldTerminalMethods.modules, () => [...this.terminals.keys()]);
  }

  public async startAsync(start: HeldTerminalStart, connection: number): Promise<number> {
    this.requireNotEnded();
    const name = start.name;
    const reserved = HeldTerminals.formatReservation(name);
    if (this.starting.has(reserved) || this.terminals.get(name.moduleId)?.has(name.key) === true)
      throw new MethodFailureException(new Failure(FailureCode.Conflict, Resources.formatHeldTerminalKeyTaken(name.key)));
    const started = Promise.withResolvers<void>();
    this.starting.set(reserved, started);
    const spawned = Promise.withResolvers<void>();
    this.spawning.set(spawned.promise, name.moduleId);
    const finishSpawn = (): void => {
      this.spawning.delete(spawned.promise);
      spawned.resolve();
    };
    try {
      const library = await this.copies.loadAsync(name.moduleId, start.libraryUrl);
      const requested = this.ender.now();
      let handle: IPseudoTerminalHandle;
      try {
        this.requireNotEnded();
        handle = TerminalLauncher.spawn(library, start.file, start.commandLine ?? [...start.arguments], {
          name: Resources.terminalName,
          cols: start.columns,
          rows: start.rows,
          cwd: start.workingFolder,
          env: start.environment,
          useConptyDll: true,
          conptyInheritCursor: start.inheritsCursor
        }, this.platform, text => this.ender.reportStart(text));
      }
      catch (error) {
        if (error instanceof MethodFailureException)
          throw error;
        throw new MethodFailureException(new Failure(FailureCode.Unavailable, Resources.formatHeldTerminalNotStarted(inspect(error))));
      }
      const terminal = new HeldTerminal(name, start.file, handle, start.columns, start.rows, this.platform, connection, new Date(), this.send);
      this.hold(terminal);
      finishSpawn();
      await HeldTerminals.waitForProcessAsync(handle, terminal);
      await this.ending.get(terminal);
      if (!this.isEnded && terminal.isEnding)
        throw HeldTerminals.notFound(name);
      this.ender.follow(terminal, requested);
      if (this.isEnded)
        await this.endAsync([terminal]);
      this.requireNotEnded();
      return terminal.processId;
    }
    finally {
      finishSpawn();
      this.starting.delete(reserved);
      started.resolve();
      this.changed();
    }
  }

  public async endAllAsync(): Promise<void> {
    this.isEnded = true;
    void this.endAsync([...this.terminals.values()].flatMap(t => [...t.values()]));
    await ProcessSignals.waitForAsync(Promise.all([...this.starting.values()].map(t => t.promise)), Resources.heldTerminalStartLimit);
    await Promise.all(this.ending.values());
    this.terminals.clear();
    this.changed();
  }

  public async listAsync(payload: JsonValue): Promise<readonly HeldTerminalRecord[]> {
    const moduleId = HeldTerminals.readModule(payload);
    await this.waitForSpawnsAsync(moduleId);
    return this.list(moduleId);
  }

  public list(moduleId: string): HeldTerminalRecord[] {
    return [...this.terminals.get(moduleId)?.values() ?? []].map(t => t.toRecord());
  }

  public attach(name: HeldTerminalName, connection: number): HeldTerminalAttachment {
    return this.find(name).attach(connection, this.hostId);
  }

  private readTarget(payload: JsonValue): HeldTerminalName {
    const { name, hostId } = HeldTerminalTarget.fromJson(payload);
    if (!Object.isNull(hostId) && hostId !== this.hostId)
      throw new MethodFailureException(new Failure(FailureCode.Conflict, Resources.formatHeldTerminalElsewhere(name.key)));
    return name;
  }

  private requireNotEnded(): void {
    if (this.isEnded)
      throw new MethodFailureException(new Failure(FailureCode.Unavailable, Resources.terminalHostStopping));
  }

  private hold(terminal: HeldTerminal): void {
    const name = terminal.name;
    const module = this.terminals.get(name.moduleId) ?? new Map<string, HeldTerminal>();
    module.set(name.key, terminal);
    this.terminals.set(name.moduleId, module);
  }

  private drop(terminal: HeldTerminal): void {
    const name = terminal.name;
    const module = this.terminals.get(name.moduleId);
    if (module?.get(name.key) !== terminal)
      return;
    module.delete(name.key);
    if (module.size === 0)
      this.terminals.delete(name.moduleId);
  }

  private write(text: HeldTerminalText): null {
    return this.act(text.name, t => t.write(text.data));
  }

  private resize(size: HeldTerminalSize): null {
    return this.act(size.name, t => t.resize(size.columns, size.rows));
  }

  private kill(signal: HeldTerminalSignal): null {
    return this.act(signal.name, t => t.kill(signal.signal));
  }

  private async waitForSpawnsAsync(moduleId: string): Promise<void> {
    await Promise.all([...this.spawning].filter(([, id]) => id === moduleId).map(([ready]) => ready));
  }

  private async forgetAsync(name: HeldTerminalName): Promise<string> {
    await this.waitForSpawnsAsync(name.moduleId);
    const terminal = this.find(name);
    const unended = await this.endAsync([terminal]);
    if (unended.includes(terminal))
      throw new MethodFailureException(new Failure(FailureCode.Internal, Resources.formatHeldTerminalNotEnded(name.key)));
    this.drop(terminal);
    terminal.release();
    this.changed();
    return terminal.stopOutcome;
  }

  private async endAsync(terminals: readonly HeldTerminal[]): Promise<readonly HeldTerminal[]> {
    const started = terminals.filter(t => !this.ending.has(t));
    const end = this.startEndAsync(started);
    for (const terminal of started)
      this.ending.set(terminal, end);
    const earlier = [...this.ending].filter(([t]) => terminals.includes(t)).map(([, u]) => u);
    return (await Promise.all(new Set([end, ...earlier]))).flat();
  }

  private async startEndAsync(terminals: readonly HeldTerminal[]): Promise<readonly HeldTerminal[]> {
    for (const terminal of terminals)
      terminal.isEnding = true;
    const unended = await this.ender.endAsync(terminals);
    for (const terminal of terminals)
      this.ending.delete(terminal);
    for (const terminal of unended)
      terminal.isEnding = false;
    return unended;
  }

  private act(name: HeldTerminalName, action: (terminal: HeldTerminal) => void): null {
    action(this.find(name));
    return null;
  }

  private find(name: HeldTerminalName): HeldTerminal {
    const terminal = this.terminals.get(name.moduleId)?.get(name.key);
    if (Object.isUndefined(terminal))
      throw HeldTerminals.notFound(name);
    return terminal;
  }

  private static notFound(name: HeldTerminalName): MethodFailureException {
    return new MethodFailureException(new Failure(FailureCode.NotFound, Resources.formatHeldTerminalNotFound(name.key)));
  }

  private static readModule(payload: JsonValue): string {
    const reader = JsonReader.fromValue(payload);
    WireContract.requireKnownFields(reader, HeldTerminals.MODULE_FIELDS);
    return WireContract.create(reader, () => reader.readNonBlankString(Resources.moduleField));
  }

  private static formatReservation(name: HeldTerminalName): string {
    return `${name.moduleId}${Resources.hashFieldSeparator}${name.key}`;
  }

  private static waitForProcessAsync(handle: IPseudoTerminalHandle, terminal: HeldTerminal): Promise<void> {
    if (handle.pid > 0)
      return Promise.resolve();
    let output: IPseudoTerminalSubscription | undefined;
    return new Promise<void>(resolve => {
      output = handle.onData(() => {
        if (handle.pid > 0)
          resolve();
      });
      void terminal.whenReleased.then(() => resolve());
    }).finally(() => output?.dispose());
  }
}
