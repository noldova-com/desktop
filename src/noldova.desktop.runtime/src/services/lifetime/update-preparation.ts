/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";
import { Failure, FailureCode, UpdateAnnouncement, type UpdateProcess, UpdateReady, type UpdateRequest, type UpdateSaved } from "@noldova/desktop.protocol";

import { MethodFailureException } from "../../exceptions/method-failure.exception.js";
import type { ConnectedClient } from "../../models/connected-client.js";
import type { EventChannel } from "../../models/event-channel.js";
import { ProductInfo } from "../../models/product-info.js";
import { Resources } from "../../resources.js";
import type { RuntimeServer } from "../endpoint/runtime-server.js";
import { FolderChanges } from "../files/folder-changes.js";
import { Installation } from "../installation/installation.js";
import type { ProcessPresence } from "../installation/process-presence.js";
import type { ProcessSupervisor } from "../process/process-supervisor.js";
import type { AppUpdates } from "./app-updates.js";

export class UpdatePreparation implements Disposable {
  private readonly server: RuntimeServer;
  private readonly presence: ProcessPresence;
  private readonly processes: ProcessSupervisor;
  private readonly updating: EventChannel;
  private readonly ended: EventChannel;
  private readonly updates: AppUpdates;
  private readonly saveWait: number;
  private readonly barrierHolderCheckInterval: number;
  private readonly installationFolder: string | null;
  private readonly platform: string;
  private update: number = 0;
  private answers: Map<number, UpdateSaved> | null = null;
  private answered: (() => void) | null = null;
  private expected: readonly ConnectedClient[] = [];
  private changes: Disposable | null = null;
  private holderCheck: NodeJS.Timeout | undefined;
  private watched: { readonly installation: Installation; readonly fail: (message: string, error: unknown) => void } | null = null;
  private isChecking: boolean = false;
  private isStale: boolean = false;

  public constructor(
    server: RuntimeServer,
    presence: ProcessPresence,
    processes: ProcessSupervisor,
    updating: EventChannel,
    ended: EventChannel,
    updates: AppUpdates,
    saveWait: number,
    barrierHolderCheckInterval: number,
    installationFolder: string | null,
    platform: string) {
    this.server = server;
    this.presence = presence;
    this.processes = processes;
    this.updating = updating;
    this.ended = ended;
    this.updates = updates;
    this.saveWait = saveWait;
    this.barrierHolderCheckInterval = barrierHolderCheckInterval;
    this.installationFolder = installationFolder;
    this.platform = platform;
  }

  public get isUpdating(): boolean {
    return !Object.isNull(this.answers);
  }

  public async prepareAsync(connection: number, request: UpdateRequest): Promise<UpdateReady> {
    const failure = new Failure(FailureCode.Updating, Resources.formatUpdating(ProductInfo.current.name));
    const installationFolder = this.installationFolder;
    if (Object.isNull(installationFolder) || request.installation !== installationFolder)
      throw new MethodFailureException(new Failure(FailureCode.InvalidParams, Resources.installationNotThisRuntimes));
    if (!Object.isNull(this.answers))
      throw new MethodFailureException(failure);
    const installation = new Installation(installationFolder, t => this.presence.isRunningAsync(t));
    const failed = Promise.withResolvers<never>();
    const fail = (message: string, error: unknown): void => {
      failed.reject(new MethodFailureException(new Failure(FailureCode.Unavailable, message), new ExceptionOptions(error)));
      this.end();
    };
    const changes = this.followFolder(installation, fail);
    const answers = new Map<number, UpdateSaved>();
    const expected = this.server.clients.filter(t => t.connection !== connection);
    const settled = Promise.withResolvers<void>();
    this.answers = answers;
    this.expected = expected;
    this.answered = settled.resolve;
    this.server.beginUpdate(failure);
    this.server.refuseAfterSave(connection);
    this.updates.begin();
    this.processes.pause();
    this.updating.publish(new UpdateAnnouncement(++this.update).toJson());
    this.watchBarrier(installation, changes, fail);
    this.settleIfAnswered(answers);
    const timer = setTimeout(settled.resolve, this.saveWait);
    try {
      await Promise.race([settled.promise, failed.promise]);
    }
    finally {
      clearTimeout(timer);
    }
    for (const client of expected)
      this.server.refuseAfterSave(client.connection);
    return this.readReadyAsync(expected, answers);
  }

  public recordSaved(connection: number, saved: UpdateSaved): void {
    if (Object.isNull(this.answers))
      throw new MethodFailureException(new Failure(FailureCode.Conflict, Resources.updateNotPreparing));
    if (!Object.isNull(saved.update) && saved.update !== this.update)
      throw new MethodFailureException(new Failure(FailureCode.Conflict, Resources.updateAnswerOfAnother));
    this.answers.set(connection, saved);
    this.server.refuseAfterSave(connection);
    this.settleIfAnswered(this.answers);
  }

  public [Symbol.dispose](): void {
    this.watched = null;
    this.unwatch();
  }

  private static isProgrammingError(error: unknown): error is Error {
    return error instanceof TypeError || error instanceof ReferenceError || error instanceof RangeError;
  }

  private settleIfAnswered(answers: ReadonlyMap<number, UpdateSaved>): void {
    if (this.expected.every(t => answers.has(t.connection)))
      this.answered?.();
  }

  private async readReadyAsync(expected: readonly ConnectedClient[], answers: ReadonlyMap<number, UpdateSaved>): Promise<UpdateReady> {
    const problems = expected.flatMap(t => answers.get(t.connection)?.problems ?? [Resources.formatClientNotAnswered(t.client)]);
    const clients = expected.flatMap((t): (readonly [number, string])[] => {
      const saved = answers.get(t.connection);
      return Object.isUndefined(saved) ? [] : [[saved.processId, t.client]];
    });
    const host = await this.processes.readLastingHostProcessIdAsync();
    const stamped: (readonly [number, string])[] = Object.isNull(host) ? clients : [...clients, [host, Resources.terminalHostRole]];
    const processes: UpdateProcess[] = [...await this.presence.stampAsync(stamped), ...this.processes.updateProcesses];
    return new UpdateReady(problems, processes);
  }

  private followFolder(installation: Installation, fail: (message: string, error: unknown) => void): Disposable {
    try {
      return FolderChanges.follow(installation.folder, () => this.check(installation, fail), t => fail(Resources.barrierUnwatchable, t), this.platform);
    }
    catch (error) {
      throw new MethodFailureException(new Failure(FailureCode.Unavailable, Resources.barrierUnwatchable), new ExceptionOptions(error));
    }
  }

  private watchBarrier(installation: Installation, changes: Disposable, fail: (message: string, error: unknown) => void): void {
    this.watched = { installation, fail };
    this.changes = changes;
    this.holderCheck = setInterval(() => this.check(installation, fail), this.barrierHolderCheckInterval).unref();
    this.check(installation, fail);
  }

  private check(installation: Installation, fail: (message: string, error: unknown) => void): void {
    if (this.isChecking) {
      this.isStale = true;
      return;
    }
    this.isChecking = true;
    void this.checkAsync(installation, fail);
  }

  private async checkAsync(installation: Installation, fail: (message: string, error: unknown) => void): Promise<void> {
    let hasEnded = false;
    let bug: Error | null = null;
    do {
      this.isStale = false;
      try {
        hasEnded = await installation.hasEndedAsync();
      }
      catch (error) {
        bug = UpdatePreparation.isProgrammingError(error) ? error : null;
      }
    } while (this.isStale && !hasEnded && Object.isNull(bug));
    this.isChecking = false;
    const watched = this.watched;
    if (Object.isNull(watched))
      return;
    if (watched.installation !== installation) {
      this.check(watched.installation, watched.fail);
      return;
    }
    if (!Object.isNull(bug))
      fail(Resources.barrierUncheckable, bug);
    else if (hasEnded)
      this.end();
  }

  private unwatch(): void {
    this.changes?.[Symbol.dispose]();
    this.changes = null;
    clearInterval(this.holderCheck);
  }

  private end(): void {
    this.watched = null;
    this.unwatch();
    this.answers = null;
    this.answered?.();
    this.answered = null;
    this.expected = [];
    this.server.endUpdate();
    this.processes.resume();
    this.updates.end();
    this.ended.publish(null);
  }
}
