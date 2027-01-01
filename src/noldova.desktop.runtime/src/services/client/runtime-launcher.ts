/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";
import { existsSync, renameSync } from "node:fs";
import { open, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";
import { type BuildIdentity, FailureCode, type RuntimeHandover, RunningWork, StopPolicy } from "@noldova/desktop.protocol";

import { BuildRelation } from "../../enums/build-relation.js";
import { UpdateBarrierStatus } from "../../enums/update-barrier-status.js";
import { BuildMismatchException } from "../../exceptions/build-mismatch.exception.js";
import { ConnectionException } from "../../exceptions/connection.exception.js";
import { EndpointRefusedException } from "../../exceptions/endpoint-refused.exception.js";
import { HandshakeClosedException } from "../../exceptions/handshake-closed.exception.js";
import type { KeyFolderNotPrivateException } from "../../exceptions/key-folder-not-private.exception.js";
import { LaunchLimitReachedException } from "../../exceptions/launch-limit-reached.exception.js";
import { LaunchSpaceException } from "../../exceptions/launch-space.exception.js";
import { LaunchTimedOutException } from "../../exceptions/launch-timed-out.exception.js";
import { LaunchException } from "../../exceptions/launch.exception.js";
import { MainProcessRefusedAgainException } from "../../exceptions/main-process-refused-again.exception.js";
import { MoveAsideRefusedException } from "../../exceptions/move-aside-refused.exception.js";
import { NoRuntimeException } from "../../exceptions/no-runtime.exception.js";
import { PreShellDataFoundException } from "../../exceptions/pre-shell-data-found.exception.js";
import { RuntimeExitedWithoutReasonException } from "../../exceptions/runtime-exited-without-reason.exception.js";
import { RuntimeExitedException } from "../../exceptions/runtime-exited.exception.js";
import { RuntimeHandoverException } from "../../exceptions/runtime-handover.exception.js";
import { StopRefusedException } from "../../exceptions/stop-refused.exception.js";
import { StopTimedOutException } from "../../exceptions/stop-timed-out.exception.js";
import { UpdateInProgressException } from "../../exceptions/update-in-progress.exception.js";
import { WorkInProgressException } from "../../exceptions/work-in-progress.exception.js";
import type { IProcessStarter } from "../../interfaces/i-process-starter.js";
import type { IRuntimeClientListener } from "../../interfaces/i-runtime-client-listener.js";
import { AppImageSource } from "../../models/app-image-source.js";
import { AttachOptions } from "../../models/attach-options.js";
import { KeyFolderRefusal } from "../../models/key-folder-refusal.js";
import type { LaunchSettings } from "../../models/launch-settings.js";
import type { LeftoverRuntime } from "../../models/leftover-runtime.js";
import { ProductInfo } from "../../models/product-info.js";
import type { RuntimeDiscovery } from "../../models/runtime-discovery.js";
import { StartedRuntime } from "../../models/started-runtime.js";
import { StartActivity } from "../../models/start-activity.js";
import { SystemErrorCode } from "../../models/system-error-code.js";
import { DataFolder } from "../data-directory/data-folder.js";
import { FolderCreation } from "../files/folder-creation.js";
import { Resources } from "../../resources.js";
import { DiagnosticRedactor } from "../diagnostics/diagnostic-redactor.js";
import { StandardErrorCap } from "../diagnostics/standard-error-cap.js";
import { DiscoveryReader } from "../discovery/discovery.reader.js";
import { KeyFolder } from "../discovery/key-folder.js";
import { FolderWatch } from "../files/folder-watch.js";
import { FullDisk } from "../files/full-disk.js";
import type { Installation } from "../installation/installation.js";
import { ProcessPresence } from "../installation/process-presence.js";
import { OwnershipLock } from "../ownership/ownership-lock.js";
import { ChildProcessStarter } from "../process/child-process-starter.js";
import { PosixProcessApi } from "../process/posix-process-api.js";
import { ProcessSignals } from "../process/process-signals.js";
import { AppImageCopyLaunch } from "./app-image-copy-launch.js";
import { AppImageExtraction } from "./app-image-extraction.js";
import { AppImageKeepalive } from "./app-image-keepalive.js";
import { BuildComparer } from "./build-comparer.js";
import { ClientSockets } from "./client-sockets.js";
import { ClosingNotice } from "./closing-notice.js";
import { ConnectedRuntimeEnder } from "./connected-runtime-ender.js";
import { ConnectedRuntimeReader } from "./connected-runtime.reader.js";
import { LeftoverRuntimeEnder } from "./leftover-runtime-ender.js";
import { OwnEndpoint } from "./own-endpoint.js";
import { RuntimeClient } from "./runtime-client.js";

export class RuntimeLauncher {
  private readonly settings: LaunchSettings;
  private readonly identity: BuildIdentity;
  private readonly starter: IProcessStarter;
  private readonly installation: Installation;
  private readonly presence: ProcessPresence;
  private readonly leftovers: LeftoverRuntimeEnder;
  private readonly connectedEnder: ConnectedRuntimeEnder;
  private readonly log: (text: string) => void;
  private readonly answering: Set<string> = new Set();
  private isAnswerUnplaced: boolean = false;
  private isProgressFailureLogged: boolean = false;
  private progressWritten: number = 0;

  public constructor(settings: LaunchSettings, identity: BuildIdentity, installation: Installation, log: (text: string) => void,
    starter: IProcessStarter = new ChildProcessStarter(), presence: ProcessPresence = ProcessPresence.create(process.platform)) {
    this.settings = settings;
    this.identity = identity;
    this.starter = starter;
    this.installation = installation;
    this.log = log;
    this.presence = presence;
    this.leftovers = LeftoverRuntimeEnder.create(settings.dataDirectory, settings.platform, AppImageSource.locateProgram(settings.environment, settings.executablePath), presence, log);
    this.connectedEnder = new ConnectedRuntimeEnder(settings.dataDirectory, settings.platform,
      ConnectedRuntimeReader.create(settings.dataDirectory, settings.platform, settings.executablePath, presence), log);
  }

  public async attachAsync(clientName: string, listener: IRuntimeClientListener, policy: StopPolicy = StopPolicy.IfIdle, options: AttachOptions = new AttachOptions()): Promise<RuntimeClient> {
    return RuntimeLauncher.requireCurrentData(await this.connectAsync(clientName, listener, policy, options));
  }

  public async moveAsideAsync(clientName: string, listener: IRuntimeClientListener, policy: StopPolicy = StopPolicy.IfIdle): Promise<RuntimeClient> {
    const client = await this.connectAsync(clientName, listener, policy, new AttachOptions());
    if (Object.isNull(client.preShellData))
      return client;

    const response = await client.moveAsideAsync().finally(() => client.close());
    const failure = response.failure;
    if (!Object.isUndefined(failure))
      throw new MoveAsideRefusedException(failure);
    return this.attachAsync(clientName, listener, policy);
  }

  public async endUnstoppedAsync(signal?: AbortSignal): Promise<boolean> {
    const directory = this.settings.dataDirectory;
    if (!OwnershipLock.isOwned(directory))
      return false;
    const endAsync = await this.findStoppingAsync(signal);
    const watch = FolderWatch.open(directory.discoveryFolder, this.log, Resources.launchCheckInterval, this.settings.platform);
    const isOver = (): boolean => signal?.aborted === true || !OwnershipLock.isOwned(directory);
    try {
      const deadline = Date.now() + this.settings.stopTimeout;
      while (!isOver() && Date.now() < deadline)
        await watch.waitAsync(deadline - Date.now(), isOver);
    }
    finally {
      watch[Symbol.dispose]();
    }
    return !isOver() && await endAsync();
  }

  public async endNowAsync(): Promise<boolean> {
    return OwnershipLock.isOwned(this.settings.dataDirectory) && await (await this.findStoppingAsync())();
  }

  public endLeftoverAsync(leftover: LeftoverRuntime): Promise<boolean> {
    return this.leftovers.endAsync(leftover);
  }

  private static requireCurrentData(client: RuntimeClient): RuntimeClient {
    const data = client.preShellData;
    if (Object.isNull(data))
      return client;
    client.close();
    throw new PreShellDataFoundException(data);
  }

  private async findStoppingAsync(signal?: AbortSignal): Promise<() => Promise<boolean>> {
    const connecting = this.connectedEnder.findAsync();
    if (!Object.isNull(connecting)) {
      const connected = await connecting;
      return () => this.connectedEnder.endFoundAsync(connected, signal);
    }
    const generation = await this.leftovers.readGenerationAsync();
    return () => this.leftovers.endRecordedAsync(generation, signal);
  }

  private async connectAsync(clientName: string, listener: IRuntimeClientListener, policy: StopPolicy, options: AttachOptions): Promise<RuntimeClient> {
    DataFolder.close(this.settings.dataDirectory.root, this.settings.platform, options.start);
    await this.closeKeyFolderAsync(options.start);
    const waiting: string[] = [];
    let isTaken = false;
    const watch = FolderWatch.open(this.settings.dataDirectory.discoveryFolder, this.log, Resources.launchCheckInterval, this.settings.platform);
    try {
      const begin = Date.now();
      let deadline = begin + this.settings.launchTimeout;
      let limit = begin + this.settings.launchLimit;
      let started: StartedRuntime | null = null;
      this.isProgressFailureLogged = false;
      let progress = await this.readProgressAsync();
      if (!Object.isNull(progress))
        limit = Math.max(limit, this.readAnnouncedEnd(progress) ?? limit);
      let activity = String.empty;
      let since = this.progressWritten;
      let duration = String.empty;
      let permit: string | null = null;
      let waited = limit - begin;
      let joining = false;
      let refusals = 0;
      let isRefusedBefore = false;
      let isStartedAgain = false;
      let generation = await this.leftovers.readGenerationAsync();
      const closing = new ClosingNotice(this.settings.launchLimit * Resources.closingNoticeShare, listener);
      for (;;) {
        const held = await this.leftovers.readGenerationAsync();
        this.placeAnswer(held);
        if (held !== generation) {
          generation = held;
          waited = Math.max(waited, this.settings.launchLimit);
          limit = Math.max(limit, Date.now() + this.settings.launchLimit);
        }
        if (joining && !OwnershipLock.isOwned(this.settings.dataDirectory)) {
          joining = false;
          deadline = Date.now() + this.settings.launchTimeout;
          waited = this.settings.launchLimit;
          limit = Date.now() + waited;
        }
        joining ||= Object.isNull(started) && this.readActivity(progress).description !== String.empty;
        const discovery = await DiscoveryReader.readAsync(this.settings.dataDirectory);
        if (!Object.isNull(discovery) && OwnershipLock.isOwned(this.settings.dataDirectory)) {
          const client = await this.tryConnectAsync(discovery, generation, clientName, listener).catch(async (error: unknown) => {
            if (refusals >= Resources.refusedTokenRetries || !await this.isRepublishedAsync(error, discovery))
              throw error;
            refusals++;
            return null;
          });
          if (!Object.isNull(client)) {
            await this.keepAsync(started, discovery).catch((error: unknown) => {
              client.close();
              throw error;
            });
            started = null;
            const handover = client.handover;
            if (Object.isNull(handover)) {
              const socket = ClientSockets.find(client);
              if (!Object.isUndefined(socket))
                this.connectedEnder.remember(socket, discovery.token);
              isTaken = true;
              return client;
            }
            if (client.isRefusedAsMainProcess && isRefusedBefore) {
              client.close();
              throw new MainProcessRefusedAgainException();
            }
            isRefusedBefore ||= client.isRefusedAsMainProcess;
            await this.resolveOtherBuildAsync(client, handover, policy, options.takeOver, watch);
            deadline = Date.now() + this.settings.launchTimeout;
            waited = this.settings.launchLimit;
            limit = Date.now() + waited;
            continue;
          }
        }
        else if (Object.isNull(started)) {
          if (!options.start)
            throw new NoRuntimeException(this.settings.dataDirectory.root);
          if (!joining) {
            await this.requireNoUpdateAsync();
            started = await this.startAsync(waiting);
            continue;
          }
        }
        else if (!started.isRunning && !OwnershipLock.isOwned(this.settings.dataDirectory)) {
          const exit = await this.describeExitAsync(started);
          if (isStartedAgain || !(exit instanceof RuntimeExitedWithoutReasonException))
            throw exit;
          this.log(Resources.launcherStartsAgain);
          isStartedAgain = true;
          started = null;
          deadline = Date.now() + this.settings.launchTimeout;
          waited = this.settings.launchLimit;
          limit = Date.now() + waited;
          continue;
        }
        const reported = await this.readProgressAsync();
        if (reported !== progress) {
          waited = RuntimeLauncher.readPatience(reported, this.settings.launchLimit);
          limit = Date.now() + waited;
        }
        progress = reported;
        const now = Date.now();
        const current = this.readActivity(progress);
        const currentPermit = current.permit;
        const changed = activity !== current.description || currentPermit !== permit;
        if (changed) {
          activity = current.description;
          permit = currentPermit;
          since = this.progressWritten;
        }
        const elapsed = activity === String.empty ? String.empty : Resources.formatStartDuration(now - since);
        if (changed || elapsed !== duration) {
          duration = elapsed;
          const cancel = Object.isNull(currentPermit) ? undefined : () => this.cancelBackup(currentPermit);
          listener.onStartProgress?.(activity, elapsed, cancel, current.explanation(this.settings.updateExplanation, now - since));
        }
        closing.update(now, OwnershipLock.isOwned(this.settings.dataDirectory), activity === String.empty && (Object.isNull(started) || !started.isRunning));
        const checking = activity === Resources.checkingBackup && !Object.isNull(permit) && (existsSync(permit) || existsSync(`${permit}${Resources.quitSuffix}`));
        if (joining && !OwnershipLock.isOwned(this.settings.dataDirectory))
          continue;
        const timeout = checking ? null : this.readTimeout(now, deadline, limit, waited);
        if (!Object.isNull(timeout) && timeout instanceof LaunchLimitReachedException && await this.isPassedAsync(generation)) {
          deadline = Date.now() + this.settings.launchTimeout;
          waited = this.settings.launchLimit;
          limit = Date.now() + waited;
          continue;
        }
        if (!Object.isNull(timeout)) {
          await RuntimeLauncher.forgetAsync(started);
          throw timeout instanceof LaunchLimitReachedException ? new LaunchLimitReachedException(waited, await this.leftovers.findAsync()) : timeout;
        }
        const remaining = (now < deadline ? deadline : limit) - Date.now();
        await watch.waitAsync(checking ? Resources.startProgressInterval : Math.min(remaining, Resources.startProgressInterval), () => this.isLost(started));
      }
    }
    catch (error) {
      throw await this.explainSpaceAsync(error);
    }
    finally {
      watch[Symbol.dispose]();
      if (isTaken && !Object.isUndefined(listener.isLeaving))
        setImmediate(() => void this.endWaitingAsync(waiting, listener));
      else
        await RuntimeLauncher.removeAsync(waiting);
    }
  }

  private async isPassedAsync(generation: string): Promise<boolean> {
    return !this.isAnswerUnplaced && !this.answering.has(generation) && await this.leftovers.endRecordedAsync(generation) || await this.leftovers.readGenerationAsync() !== generation;
  }

  private placeAnswer(generation: string): void {
    if (!this.isAnswerUnplaced || !LeftoverRuntimeEnder.isWhole(generation))
      return;
    this.answering.add(generation);
    this.isAnswerUnplaced = false;
  }

  private static async removeAsync(waiting: readonly string[]): Promise<void> {
    await Promise.allSettled(waiting.map(t => rm(t, { force: true })));
  }

  private async endWaitingAsync(waiting: readonly string[], listener: IRuntimeClientListener): Promise<void> {
    if (listener.isLeaving?.() !== true)
      await RuntimeLauncher.removeAsync(waiting);
  }

  private async closeKeyFolderAsync(isMade: boolean): Promise<void> {
    try {
      await KeyFolder.requirePrivateAsync(this.settings.dataDirectory, isMade);
    }
    catch (error) {
      throw await this.explainSpaceAsync(error);
    }
  }

  private async explainSpaceAsync(error: unknown): Promise<unknown> {
    if (!(error instanceof RuntimeExitedException || error instanceof RuntimeExitedWithoutReasonException || FullDisk.isSuspectedFrom(error)))
      return error;
    const disk = await FullDisk.findAsync(this.settings.dataDirectory);
    if (Object.isNull(disk))
      return error;
    this.log(Resources.formatLaunchOnFullDisk(String(error)));
    return new LaunchSpaceException(disk.folder, disk.neededBytes, disk.freeBytes, new ExceptionOptions(error));
  }

  private isLost(started: StartedRuntime | null): boolean {
    return (Object.isNull(started) || !started.isRunning) && !OwnershipLock.isOwned(this.settings.dataDirectory);
  }

  private readTimeout(now: number, deadline: number, limit: number, waited: number): LaunchException | null {
    if (now < deadline)
      return null;
    const isOwned = OwnershipLock.isOwned(this.settings.dataDirectory);
    if (isOwned && now < limit)
      return null;
    return isOwned ? new LaunchLimitReachedException(waited) : new LaunchTimedOutException();
  }

  private async readProgressAsync(): Promise<string | null> {
    const file = this.settings.dataDirectory.startProgressFile;
    try {
      const handle = await open(file, Resources.readFlag);
      try {
        this.progressWritten = (await handle.stat()).mtimeMs;
        return await handle.readFile(Resources.utf8Encoding);
      }
      finally {
        await handle.close();
      }
    }
    catch (error) {
      if (!SystemErrorCode.isAny(error, Resources.missingPathCodes) && !this.isProgressFailureLogged) {
        this.isProgressFailureLogged = true;
        this.log(Resources.formatStartProgressNotRead(file, String(error)));
      }
      return null;
    }
  }

  private readActivity(progress: string | null): StartActivity {
    const text = progress ?? String.empty;
    const match = Resources.startActivityPattern.exec(text) ?? Resources.backupActivityPattern.exec(text);
    if (Object.isNull(match) || !OwnershipLock.isOwned(this.settings.dataDirectory) || !RuntimeLauncher.isRunning(Number(match[1])))
      return StartActivity.none;
    if (match[2] === Resources.migrateActivity)
      return new StartActivity(Resources.migratingDatabase);
    if (match[2] === Resources.restoreActivity)
      return new StartActivity(Resources.restoringBackup);
    const description = match[2] === Resources.copyActivity ? Resources.copyingDatabase : Resources.checkingBackup;
    return new StartActivity(description, `${this.settings.dataDirectory.startProgressFile}.${match[3]}`);
  }

  private cancelBackup(file: string): void {
    try {
      renameSync(file, `${file}${Resources.quitSuffix}`);
    }
    catch (error) {
      if (!SystemErrorCode.isAny(error, Resources.missingPathCodes))
        this.log(Resources.formatBackupNotCancelled(file, String(error)));
    }
  }

  private readAnnouncedEnd(progress: string): number | null {
    const announced = Resources.startProgressAnnouncementPattern.exec(progress);
    if (Object.isNull(announced) || !OwnershipLock.isOwned(this.settings.dataDirectory) || !RuntimeLauncher.isRunning(Number(announced[1])))
      return null;
    return Math.min(this.progressWritten, Date.now()) + Math.min(Number(announced[2]), Resources.unmeasuredStepLimit);
  }

  private static isRunning(processId: number): boolean {
    try {
      return new StartedRuntime(processId, String.empty).isRunning;
    }
    catch (error) {
      SystemErrorCode.expect(error, Resources.refusedProcessCode);
      return false;
    }
  }

  private static readPatience(progress: string | null, launchLimit: number): number {
    const wait = Resources.startProgressWaitPattern.exec(progress ?? String.empty)?.[1];
    return Object.isUndefined(wait) ? launchLimit : Math.max(launchLimit, Math.min(Number(wait), Resources.unmeasuredStepLimit));
  }

  private static async forgetAsync(started: StartedRuntime | null): Promise<void> {
    if (!Object.isNull(started))
      await rm(started.startLog, { force: true });
  }

  private async keepAsync(started: StartedRuntime | null, discovery: RuntimeDiscovery): Promise<void> {
    if (Object.isNull(started) || started.processId !== discovery.processId) {
      await RuntimeLauncher.forgetAsync(started);
      return;
    }
    const directory = this.settings.dataDirectory;
    try {
      await StandardErrorCap.keepAsync(directory.runtimeErrorsLog, directory.previousRuntimeErrorsLog, new DiagnosticRedactor(homedir(), [ProductInfo.current.name]));
    }
    catch (error) {
      if (!SystemErrorCode.isAny(error, Resources.errorsCapSkippedCodes))
        throw error;
      if (!SystemErrorCode.is(error, Resources.missingFileErrorCode))
        return;
    }
    try {
      await rename(started.startLog, directory.runtimeErrorsLog);
    }
    catch (error) {
      if (!SystemErrorCode.isAny(error, Resources.startLogKeptCodes))
        throw error;
    }
  }

  private async describeExitAsync(started: StartedRuntime): Promise<LaunchException | KeyFolderNotPrivateException> {
    const text = await readFile(started.startLog, Resources.utf8Encoding);
    await rm(started.startLog, { force: true });
    await this.requireNoUpdateAsync().catch((error: unknown) => {
      if (error instanceof UpdateInProgressException)
        throw error;
    });
    const refusal = KeyFolderRefusal.find(text);
    if (!Object.isNull(refusal))
      return refusal;
    const reason = new DiagnosticRedactor(homedir(), [ProductInfo.current.name]).redact(text.slice(-Resources.startLogTailLength).trim());
    return String.isNullOrWhitespace(reason) ? new RuntimeExitedWithoutReasonException() : new RuntimeExitedException(reason);
  }

  private async tryConnectAsync(discovery: RuntimeDiscovery, generation: string, clientName: string, listener: IRuntimeClientListener): Promise<RuntimeClient | null> {
    try {
      const endpoint = await OwnEndpoint.resolveAsync(discovery.endpoint, this.settings.dataDirectory.runtimeSocket);
      return await RuntimeClient.connectAsync(endpoint, discovery.token, this.identity, clientName, listener, this.settings.clientSettings);
    }
    catch (error) {
      if (error instanceof HandshakeClosedException) {
        this.answering.add(generation);
        this.isAnswerUnplaced ||= !LeftoverRuntimeEnder.isWhole(generation) || await this.leftovers.readGenerationAsync() !== generation;
      }
      if (error instanceof EndpointRefusedException && !ProcessSignals.isRunning(discovery.processId))
        return null;
      if (error instanceof ConnectionException && Object.isNull(error.failure))
        return null;
      throw error;
    }
  }

  private async isRepublishedAsync(error: unknown, discovery: RuntimeDiscovery): Promise<boolean> {
    return error instanceof ConnectionException && error.failure?.code === FailureCode.Unauthorized &&
      (await DiscoveryReader.readAsync(this.settings.dataDirectory))?.token !== discovery.token;
  }

  private async resolveOtherBuildAsync(client: RuntimeClient, handover: RuntimeHandover, policy: StopPolicy, takeOver: boolean, watch: FolderWatch): Promise<void> {
    if (BuildComparer.compare(this.identity, handover.identity) === BuildRelation.Older) {
      client.close();
      throw new RuntimeHandoverException(handover);
    }
    if (!takeOver) {
      client.close();
      throw new BuildMismatchException(handover);
    }

    const response = await client.stopAsync(policy).finally(() => client.close());
    const failure = response.failure;
    if (!Object.isUndefined(failure)) {
      if (failure.code === FailureCode.Conflict && !Object.isUndefined(failure.details))
        throw new WorkInProgressException(RunningWork.fromJson(failure.details));
      throw new StopRefusedException(failure);
    }
    const deadline = Date.now() + this.settings.stopTimeout;
    while (OwnershipLock.isOwned(this.settings.dataDirectory)) {
      if (Date.now() >= deadline)
        throw new StopTimedOutException();
      await watch.waitAsync(deadline - Date.now(), () => !OwnershipLock.isOwned(this.settings.dataDirectory));
    }
  }

  private async requireNoUpdateAsync(): Promise<void> {
    const status = await this.installation.checkAsync(this.identity.productVersion);
    if (status !== UpdateBarrierStatus.None)
      throw new UpdateInProgressException(status);
  }

  private async startAsync(waiting: string[]): Promise<StartedRuntime> {
    const directory = this.settings.dataDirectory;
    const unique = randomUUID();
    const startLogName = Resources.formatStartLogName(unique);
    const launchArguments = [
      this.settings.entryPath,
      Resources.dataDirectoryArgument,
      directory.root,
      Resources.idleGraceArgument,
      String(this.settings.idleGraceMilliseconds),
      Resources.launchTimeoutArgument,
      String(this.settings.launchTimeout),
      Resources.startLogArgument,
      startLogName,
      Resources.installationArgument,
      this.installation.folder,
      ...Object.isNull(this.settings.settingsSource) ? [] : [Resources.settingsFromArgument, this.settings.settingsSource.root]
    ];
    const source = this.settings.platform === Resources.linuxPlatform ? AppImageSource.find(this.settings.environment, this.settings.executablePath) : null;
    await FolderCreation.createAsync(directory.logsFolder);
    const startLog = path.join(directory.logsFolder, startLogName);
    const marker = startLog + Resources.waitingSuffix;
    waiting.push(marker);
    await writeFile(marker, String(process.pid), { mode: Resources.privateFileMode });
    const processId = await (Object.isNull(source)
      ? this.starter.startAsync(this.settings.executablePath, launchArguments, this.settings.environment, startLog)
      : new AppImageCopyLaunch(this.starter, PosixProcessApi.create(), this.presence, AppImageKeepalive.open, AppImageExtraction.extractAsync, this.log)
        .startAsync(source, this.settings.executablePath, launchArguments, this.settings.environment, startLog, path.join(directory.logsFolder, Resources.formatCopyRecordName(unique))));
    return new StartedRuntime(processId, startLog);
  }
}
