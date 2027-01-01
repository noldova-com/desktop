/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";
import type { JsonValue } from "@noldova/context.json";
import {
  FailureCode, type QualifiedName, type Response, ShellMethods, StopPolicy, StopRequest, type UpdateProcess, UpdateReady, UpdateRequest, WorkReport
} from "@noldova/desktop.protocol";
import { BackupSpaceException, ConnectionException, DataDirectory, type Installation, type ProcessPresence, ProcessSettings, UpdateBackup, UpdateBarrier, UpdateBarrierState } from "@noldova/desktop.runtime";

import { QuitChoice } from "../enums/quit-choice.js";
import { DatabasesNotBackedUpException } from "../exceptions/databases-not-backed-up.exception.js";
import { ProcessesNotExitedException } from "../exceptions/processes-not-exited.exception.js";
import { UpdateHandoffException } from "../exceptions/update-handoff.exception.js";
import { UpdateHolderNotFoundException } from "../exceptions/update-holder-not-found.exception.js";
import { UpdateRefusedException } from "../exceptions/update-refused.exception.js";
import { UpdateRuntimeNotReachedException } from "../exceptions/update-runtime-not-reached.exception.js";
import { UpdateSpaceException } from "../exceptions/update-space.exception.js";
import { UpdateStopFailedUnexpectedlyException } from "../exceptions/update-stop-failed-unexpectedly.exception.js";
import { UpdateStopException } from "../exceptions/update-stop.exception.js";
import { UpdateUnderWayException } from "../exceptions/update-under-way.exception.js";
import { UpdateUnsavedException } from "../exceptions/update-unsaved.exception.js";
import type { IUpdateTarget } from "../interfaces/i-update-target.js";
import type { IUpdateWorkAsker } from "../interfaces/i-update-work-asker.js";
import { UpdateStopResult } from "../models/update-stop-result.js";
import { Resources } from "../resources.js";
import type { AppImageRestart } from "./app-image-restart.js";

export class UpdateStop {
  private readonly installation: Installation;
  private readonly presence: Pick<ProcessPresence, "stampAsync" | "isRunningAsync">;
  private readonly connectAsync: (dataDirectory: string, onChange: () => void, onResumed: () => void) => Promise<IUpdateTarget | null>;
  private readonly asker: IUpdateWorkAsker;
  private readonly processId: number;
  private readonly productVersion: string;
  private readonly now: () => number;
  private readonly wait: (milliseconds: number, signal?: AbortSignal) => Promise<void>;
  private readonly restart: AppImageRestart | null;
  private readonly log: (text: string) => void;
  private readonly backUpAsync: (dataDirectory: string) => Promise<unknown>;
  private readonly requireSpaceAsync: (dataDirectories: readonly string[]) => Promise<void>;
  private readonly requireListedAsync: (dataDirectory: string, processes: readonly UpdateProcess[]) => Promise<void>;
  private readonly held: Map<string, PromiseWithResolvers<void>> = new Map();
  private changed: PromiseWithResolvers<void> = Promise.withResolvers<void>();

  public constructor(
    installation: Installation,
    presence: Pick<ProcessPresence, "stampAsync" | "isRunningAsync">,
    connectAsync: (dataDirectory: string, onChange: () => void, onResumed: () => void) => Promise<IUpdateTarget | null>,
    asker: IUpdateWorkAsker,
    processId: number,
    productVersion: string,
    now: () => number,
    wait: (milliseconds: number, signal?: AbortSignal) => Promise<void>,
    restart: AppImageRestart | null,
    log: (text: string) => void,
    backUpAsync: (dataDirectory: string) => Promise<unknown> = t => UpdateBackup.createAsync(new DataDirectory(t)),
    requireSpaceAsync: (dataDirectories: readonly string[]) => Promise<void> = t => UpdateBackup.requireSpaceAsync(t.map(u => new DataDirectory(u))),
    requireListedAsync: (dataDirectory: string, processes: readonly UpdateProcess[]) => Promise<void> = () => Promise.resolve()) {
    this.installation = installation;
    this.presence = presence;
    this.connectAsync = connectAsync;
    this.asker = asker;
    this.processId = processId;
    this.productVersion = productVersion;
    this.now = now;
    this.wait = wait;
    this.restart = restart;
    this.log = log;
    this.backUpAsync = backUpAsync;
    this.requireSpaceAsync = requireSpaceAsync;
    this.requireListedAsync = requireListedAsync;
  }

  public async runAsync(version: string, handOffAsync: () => Promise<number | null>): Promise<UpdateStopResult> {
    const targets: IUpdateTarget[] = [];
    let isHeld = false;
    let isHandedOff = false;
    this.changed = Promise.withResolvers<void>();
    try {
      targets.push(...await this.connectAllAsync(await this.installation.listDataDirectoriesAsync()));
      const dataDirectories = new Set(targets.map(t => t.dataDirectory));
      let work = await this.rereadWorkAsync(targets);
      let holder: UpdateProcess;
      let processes: readonly UpdateProcess[];
      for (;;) {
        if (work.length > 0 && await this.asker.askAsync(work, () => this.rereadWorkAsync(targets), t => this.waitForChangeAsync(t)) === QuitChoice.Cancel)
          return UpdateStopResult.cancelled();
        holder = await this.stampSelfAsync();
        isHeld = await this.installation.holdAsync(new UpdateBarrier(holder, version, UpdateBarrierState.Preparing, null), this.productVersion);
        if (!isHeld)
          throw new UpdateUnderWayException();
        const recorded = await this.installation.listDataDirectoriesAsync();
        recorded.forEach(t => dataDirectories.add(t));
        targets.push(...await this.connectAllAsync(recorded.filter(t => !targets.some(u => u.dataDirectory === t))));
        processes = await this.prepareAllAsync(targets);
        for (const dataDirectory of dataDirectories)
          await this.requireListedAsync(dataDirectory, processes);
        if (await this.stopAllAsync(targets))
          break;
        isHeld = false;
        await this.letGoAsync();
        if (this.asker.choice === QuitChoice.Cancel)
          return UpdateStopResult.cancelled();
        work = await this.rereadWorkAsync(targets);
      }
      await this.verifyAsync([...targets.map(t => t.runtime), ...processes.filter(t => t.role !== Resources.clientName)], new ProcessSettings().stopLimit + Resources.updateStopMargin);
      const backedUp = [...dataDirectories];
      await UpdateStop.expectBackupAsync(backedUp.join(Resources.listSeparator), () => this.requireSpaceAsync(backedUp));
      for (const dataDirectory of backedUp)
        await UpdateStop.expectBackupAsync(dataDirectory, () => this.backUpAsync(dataDirectory));
      await this.installation.replaceAsync(new UpdateBarrier(holder, version, UpdateBarrierState.Closing, null));
      await this.verifyAsync(await this.listOtherMainProcessesAsync(processes), Resources.updateExitWait);
      await this.installation.replaceAsync(new UpdateBarrier(holder, version, UpdateBarrierState.HandedOff, null));
      await this.restart?.startAsync();
      const successor = await handOffAsync();
      isHandedOff = true;
      return UpdateStopResult.handedOff(await this.recordHandoffAsync(holder, version, successor));
    }
    catch (error) {
      if (!isHandedOff)
        this.restart?.cancel();
      if (isHeld && !isHandedOff)
        await this.releaseAsync();
      throw error instanceof UpdateStopException || error instanceof UpdateHandoffException ? error : new UpdateStopFailedUnexpectedlyException(new ExceptionOptions(error));
    }
    finally {
      for (const target of targets)
        target.connection.close();
    }
  }

  private static async expectBackupAsync(dataDirectory: string, actionAsync: () => Promise<unknown>): Promise<void> {
    try {
      await actionAsync();
    }
    catch (error) {
      throw error instanceof BackupSpaceException ? new UpdateSpaceException(error) : new DatabasesNotBackedUpException(dataDirectory, error);
    }
  }

  private async connectAllAsync(dataDirectories: readonly string[]): Promise<readonly IUpdateTarget[]> {
    const failures: unknown[] = [];
    const results = await Promise.all(dataDirectories.map(t => this.connectAsync(t, () => this.changed.resolve(), () => this.held.get(t)?.resolve()).catch((error: unknown) => {
      failures.push(error);
      return null;
    })));
    const targets = results.filter(t => !Object.isNull(t));
    if (failures.length === 0)
      return targets;
    for (const target of targets)
      target.connection.close();
    throw failures[0];
  }

  private async waitForChangeAsync(signal: AbortSignal): Promise<void> {
    signal.throwIfAborted();
    const aborted = Promise.withResolvers<void>();
    const abort = (): void => aborted.resolve();
    signal.addEventListener(Resources.abortEvent, abort, { once: true });
    try {
      await Promise.race([this.changed.promise, aborted.promise]);
    }
    finally {
      signal.removeEventListener(Resources.abortEvent, abort);
    }
    signal.throwIfAborted();
    this.changed = Promise.withResolvers<void>();
  }

  private async readWorkAsync(targets: readonly IUpdateTarget[]): Promise<readonly string[]> {
    return (await Promise.all(targets.map(t => this.readTargetWorkAsync(t).catch((error: unknown) => {
      if (error instanceof UpdateRuntimeNotReachedException && !t.connection.isConnected)
        return [];
      throw error;
    })))).flat();
  }

  private async rereadWorkAsync(targets: IUpdateTarget[]): Promise<readonly string[]> {
    const work = await Promise.all(targets.map(t => this.readTargetWorkAsync(t).catch((error: unknown) => {
      if (error instanceof UpdateRuntimeNotReachedException)
        return null;
      throw error;
    })));
    for (const target of targets.filter((_, index) => Object.isNull(work[index]))) {
      target.connection.close();
      targets.splice(targets.indexOf(target), 1);
    }
    return work.filter(t => !Object.isNull(t)).flat();
  }

  private async readTargetWorkAsync(target: IUpdateTarget): Promise<readonly string[]> {
    const response = await UpdateStop.callAsync(target, ShellMethods.work, null, Resources.workQueryTimeout);
    if (!Object.isUndefined(response.failure))
      throw new UpdateRefusedException(target.dataDirectory, response.failure);
    return WorkReport.fromJson(response.payload).descriptions.map(t => Resources.formatUpdateWork(t, target.dataDirectory));
  }

  private async listOtherMainProcessesAsync(processes: readonly UpdateProcess[]): Promise<readonly UpdateProcess[]> {
    const mainProcesses = [...processes.filter(t => t.role === Resources.clientName), ...await this.installation.listMainProcessesAsync()];
    return mainProcesses.filter((t, index) => t.processId !== this.processId && mainProcesses.findIndex(u => u.processId === t.processId) === index);
  }

  private async releaseAsync(): Promise<void> {
    try {
      await this.installation.releaseAsync();
    }
    catch {
      await this.wait(Resources.barrierReleaseRetryDelay);
      await this.installation.releaseAsync().catch((failure: unknown) => this.log(Resources.formatUpdateBarrierNotReleased(String(failure))));
    }
  }

  private async stampSelfAsync(): Promise<UpdateProcess> {
    const [holder] = await this.presence.stampAsync([[this.processId, Resources.clientName]]);
    if (Object.isUndefined(holder))
      throw new UpdateHolderNotFoundException();
    return holder;
  }

  private async recordHandoffAsync(holder: UpdateProcess, version: string, processId: number | null): Promise<boolean> {
    if (Object.isNull(processId))
      return true;
    const stamped = await this.presence.stampAsync([[processId, Resources.handoffRole]]).catch((failure: unknown) => {
      this.log(Resources.formatHandoffNotStamped(String(failure)));
      return null;
    });
    if (Object.isNull(stamped))
      return false;
    const [handoff] = stamped;
    if (Object.isUndefined(handoff))
      return true;
    try {
      await this.installation.replaceAsync(new UpdateBarrier(holder, version, UpdateBarrierState.HandedOff, handoff));
      return true;
    }
    catch (failure) {
      this.log(Resources.formatHandoffNotRecorded(String(failure)));
      return false;
    }
  }

  private async letGoAsync(): Promise<void> {
    await this.releaseAsync();
    const resumed = new AbortController();
    await Promise.race([Promise.all([...this.held.values()].map(t => t.promise)), this.wait(Resources.updateResumeWait, resumed.signal)]);
    resumed.abort();
  }

  private async prepareAllAsync(targets: IUpdateTarget[]): Promise<readonly UpdateProcess[]> {
    const failures: unknown[] = [];
    const processes = await Promise.all(targets.map(t => this.prepareOrReplaceAsync(targets, t).catch((error: unknown) => {
      failures.push(error);
      return [];
    })));
    if (failures.length > 0)
      throw failures[0];
    return processes.flat();
  }

  private async prepareOrReplaceAsync(targets: IUpdateTarget[], target: IUpdateTarget): Promise<readonly UpdateProcess[]> {
    try {
      return await this.prepareAsync(target);
    }
    catch (error) {
      if (!(error instanceof UpdateRuntimeNotReachedException) || target.connection.isConnected || !await this.hasExitedAsync(target.runtime))
        throw error;
    }
    target.connection.close();
    const others = await this.connectAllAsync([target.dataDirectory]);
    targets.splice(targets.indexOf(target), 1, ...others);
    return (await Promise.all(others.map(t => this.prepareAsync(t)))).flat();
  }

  private async hasExitedAsync(process: UpdateProcess): Promise<boolean> {
    try {
      await this.verifyAsync([process], Resources.updateExitWait);
      return true;
    }
    catch (error) {
      if (error instanceof ProcessesNotExitedException)
        return false;
      throw error;
    }
  }

  private async prepareAsync(target: IUpdateTarget): Promise<readonly UpdateProcess[]> {
    this.held.set(target.dataDirectory, Promise.withResolvers<void>());
    const request = new UpdateRequest(this.installation.folder);
    const response = await UpdateStop.callAsync(target, ShellMethods.update, request.toJson(), Resources.updatePrepareTimeout);
    if (!Object.isUndefined(response.failure))
      throw new UpdateRefusedException(target.dataDirectory, response.failure);
    const ready = UpdateReady.fromJson(response.payload);
    if (!ready.isReady)
      throw new UpdateUnsavedException(target.dataDirectory, ready.problems);
    return ready.processes;
  }

  private async stopAllAsync(targets: readonly IUpdateTarget[]): Promise<boolean> {
    const isWorkLeft = this.asker.choice !== QuitChoice.Stop && (await this.readWorkAsync(targets)).length > 0;
    const choice = this.asker.choice;
    if (choice === QuitChoice.Cancel || (choice !== QuitChoice.Stop && isWorkLeft))
      return false;
    this.asker.withdraw();
    const policy = choice === QuitChoice.Stop ? StopPolicy.StopWork : StopPolicy.IfIdle;
    const refusals = (await Promise.all(targets.map(t => this.stopAsync(t, policy)))).filter(t => !Object.isNull(t));
    const [refusal] = refusals;
    if (Object.isUndefined(refusal))
      return true;
    if (policy === StopPolicy.IfIdle && refusals.length === targets.length && refusals.every(t => t.failure.code === FailureCode.Conflict))
      return false;
    throw refusal;
  }

  private async stopAsync(target: IUpdateTarget, policy: StopPolicy): Promise<UpdateRefusedException | null> {
    try {
      const response = await UpdateStop.callAsync(target, ShellMethods.stop, new StopRequest(policy).toJson(), Resources.updatePrepareTimeout);
      return Object.isUndefined(response.failure) ? null : new UpdateRefusedException(target.dataDirectory, response.failure);
    }
    catch (error) {
      if (!(error instanceof UpdateRuntimeNotReachedException))
        throw error;
      this.log(Resources.formatUpdateStopUnanswered(target.dataDirectory, String(error.cause)));
      return null;
    }
  }

  private static async callAsync(target: IUpdateTarget, method: QualifiedName, payload: JsonValue, timeout: number): Promise<Response> {
    try {
      return await target.connection.callAsync(method, payload, timeout);
    }
    catch (error) {
      throw error instanceof ConnectionException ? new UpdateRuntimeNotReachedException(target.dataDirectory, new ExceptionOptions(error)) : error;
    }
  }

  private async verifyAsync(processes: readonly UpdateProcess[], milliseconds: number): Promise<void> {
    const deadline = this.now() + milliseconds;
    let running = processes;
    for (;;) {
      const checks = await Promise.all(running.map(t => this.presence.isRunningAsync(t)));
      running = running.filter((_, index) => checks[index]);
      if (running.length === 0)
        return;
      if (this.now() >= deadline)
        throw new ProcessesNotExitedException(running, milliseconds);
      await this.wait(Resources.updateExitInterval);
    }
  }
}
