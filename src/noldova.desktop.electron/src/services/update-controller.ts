/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";

import "@noldova/context.core";
import { JsonException, type JsonObject, type JsonValue } from "@noldova/context.json";

import { UpdateStateKind } from "../enums/update-state-kind.js";
import { StaleUpdateException } from "../exceptions/stale-update.exception.js";
import { UpdateHandoffException } from "../exceptions/update-handoff.exception.js";
import { UpdateStopException } from "../exceptions/update-stop.exception.js";
import { UpdateException } from "../exceptions/update.exception.js";
import type { IDeviceFileStore } from "../interfaces/i-device-file-store.js";
import type { IUpdateCheckLock } from "../interfaces/i-update-check-lock.js";
import type { IUpdater } from "../interfaces/i-updater.js";
import { UpdateReadyRecord } from "../models/update-ready-record.js";
import { UpdateStatus } from "../models/update-status.js";
import { UpdateVersion } from "../models/update-version.js";
import { Resources } from "../resources.js";

export class UpdateController {
  private static readonly UNREAD: unique symbol = Symbol();

  private readonly updater: IUpdater;
  private readonly record: IDeviceFileStore;
  private readonly lock: IUpdateCheckLock;
  private readonly currentVersion: string;
  private readonly mustMove: boolean;
  private readonly readRefusal: () => string | null;
  private readonly publish: (status: UpdateStatus) => void;
  private readonly postReadyAsync: (version: string) => Promise<boolean>;
  private readonly log: (text: string) => void;
  private readonly now: () => number;
  private readonly schedule: (delay: number, run: () => void) => () => void;
  private readonly restartAsync: ((record: UpdateReadyRecord) => Promise<void>) | null;
  private readonly tellFailure: (reason: string) => void;
  private current: UpdateStatus = new UpdateStatus(UpdateStateKind.UpToDate, null, null, null, null, false);
  private ready: UpdateReadyRecord | undefined;
  private choice: string = Resources.automaticUpdateChecks;
  private startedAt: number | undefined;
  private lastAutomatic: number | undefined;
  private lastRequested: number | undefined;
  private cancelTimer: (() => void) | undefined;
  private isNotifying: boolean = false;
  private isNotifyPending: boolean = false;
  private isStopped: boolean = false;
  private isRestarting: boolean = false;
  private lockHolds: number = 0;
  private lockTurn: Promise<boolean> = Promise.resolve(false);
  private replacing: Promise<boolean> | undefined;

  public constructor(
    updater: IUpdater,
    record: IDeviceFileStore,
    lock: IUpdateCheckLock,
    currentVersion: string,
    mustMove: boolean,
    readRefusal: () => string | null,
    publish: (status: UpdateStatus) => void,
    postReadyAsync: (version: string) => Promise<boolean>,
    log: (text: string) => void,
    now: () => number,
    schedule: (delay: number, run: () => void) => () => void,
    restartAsync: ((record: UpdateReadyRecord) => Promise<void>) | null,
    tellFailure: (reason: string) => void) {
    this.updater = updater;
    this.record = record;
    this.lock = lock;
    this.currentVersion = currentVersion;
    this.mustMove = mustMove;
    this.readRefusal = readRefusal;
    this.publish = publish;
    this.postReadyAsync = postReadyAsync;
    this.log = log;
    this.now = now;
    this.schedule = schedule;
    this.restartAsync = restartAsync;
    this.tellFailure = tellFailure;
    this.ready = undefined;
    this.startedAt = undefined;
    this.lastAutomatic = undefined;
    this.lastRequested = undefined;
    this.cancelTimer = undefined;
    this.replacing = undefined;
  }

  public static async hashFileAsync(file: string): Promise<string> {
    const hash = createHash(Resources.sha512Algorithm);
    for await (const chunk of createReadStream(file))
      hash.update(chunk);
    return hash.digest(Resources.base64Encoding);
  }

  public get status(): UpdateStatus {
    return this.current;
  }

  private get shownReady(): UpdateReadyRecord | undefined {
    return this.current.kind === UpdateStateKind.Ready ? this.ready : undefined;
  }

  public async startAsync(): Promise<void> {
    this.startedAt = this.now();
    const record = await this.readRecordAsync();
    if (!Object.isNull(record))
      this.adopt(record, null);
    this.arm();
  }

  public follow(choice: JsonValue): void {
    const next = Object.isString(choice) && Resources.updateCheckChoices.includes(choice) ? choice : Resources.automaticUpdateChecks;
    if (next === this.choice)
      return;
    this.choice = next;
    this.arm();
  }

  public act(action: unknown): boolean {
    if (this.isStopped)
      return false;
    if (action === Resources.updateCheckAction && !this.current.isBusy && !this.isRestarting) {
      void this.checkAsync(true);
      if (this.choice === Resources.automaticUpdateChecks && !Object.isUndefined(this.startedAt)) {
        this.lastRequested = this.now();
        this.arm();
      }
      return true;
    }
    const ready = this.ready;
    const restartAsync = this.restartAsync;
    if (action !== Resources.updateRestartAction || Object.isUndefined(ready) || Object.isNull(restartAsync) || this.isRestarting)
      return false;
    void this.restartReadyAsync(ready, restartAsync);
    return true;
  }

  public async notifyAsync(): Promise<void> {
    if (this.isNotifying) {
      this.isNotifyPending = true;
      return;
    }
    this.isNotifying = true;
    try {
      do {
        this.isNotifyPending = false;
        await this.notifyOnceAsync();
      } while (this.isNotifyPending);
    }
    finally {
      this.isNotifying = false;
    }
  }

  public stop(): void {
    this.isStopped = true;
    this.cancelTimer?.();
    this.cancelTimer = undefined;
    this.updater.cancel();
  }

  private async restartReadyAsync(ready: UpdateReadyRecord, restartAsync: (record: UpdateReadyRecord) => Promise<void>): Promise<void> {
    this.isRestarting = true;
    const reason = await this.tryRestartAsync(ready, restartAsync);
    if (!Object.isNull(reason))
      this.tellFailure(reason);
  }

  private async tryRestartAsync(ready: UpdateReadyRecord, restartAsync: (record: UpdateReadyRecord) => Promise<void>): Promise<string | null> {
    if (!Object.isNull(this.current.reason))
      this.showReady(ready, this.current.next, this.current.checkedAt, null);
    if (!Object.isUndefined(this.replacing))
      this.updater.cancel();
    const isLocked = await this.acquireAsync().catch((error: unknown) => {
      this.log(Resources.formatUpdateRestartNotLocked(String(error)));
      return false;
    });
    await this.replacing;
    let chosen = ready;
    try {
      chosen = await this.chooseReadyAsync(ready);
      await restartAsync(chosen);
      return null;
    }
    catch (error) {
      const reason = this.explain(error);
      if (error instanceof StaleUpdateException)
        await this.dropReadyAsync(chosen, reason);
      else
        this.showReady(chosen, this.current.next, this.current.checkedAt, reason);
      return reason;
    }
    finally {
      if (isLocked)
        await this.releaseAsync();
      this.isRestarting = false;
    }
  }

  private async chooseReadyAsync(ready: UpdateReadyRecord): Promise<UpdateReadyRecord> {
    const found = await this.inspectRecordAsync();
    let current = ready;
    if (this.ready instanceof UpdateReadyRecord)
      current = this.ready;
    if (!(found instanceof UpdateReadyRecord) || UpdateVersion.isNewer(current.version, found.version))
      return current;
    this.ready = found;
    if (found.version !== this.current.version)
      this.showReady(found, this.current.next, this.current.checkedAt, null);
    return found;
  }

  private async dropReadyAsync(stale: UpdateReadyRecord, reason: string): Promise<void> {
    const found = await this.inspectRecordAsync();
    if (found instanceof UpdateReadyRecord && UpdateVersion.isNewer(found.version, stale.version)) {
      this.ready = found;
      this.showReady(found, this.current.next, this.current.checkedAt, reason);
      return;
    }
    this.ready = undefined;
    this.set(new UpdateStatus(UpdateStateKind.Failed, null, null, this.current.checkedAt, reason, this.mustMove));
    if (found !== UpdateController.UNREAD)
      await this.record.deleteAsync().catch((failure: unknown) => this.log(Resources.formatUpdateRecordDropped(String(failure))));
  }

  private async notifyOnceAsync(): Promise<void> {
    const ready = this.ready;
    if (Object.isUndefined(ready) || ready.isNotified || this.isStopped)
      return;
    try {
      const stored = await this.record.readAsync();
      const notified = Object.isNull(stored) ? null : UpdateReadyRecord.fromJson(stored);
      if (!Object.isNull(notified) && UpdateVersion.isNewer(notified.version, ready.version))
        return;
      if (notified?.version === ready.version && notified.isNotified) {
        if (this.ready?.version === ready.version)
          this.ready = this.ready.notified();
        return;
      }
      if (!await this.postReadyAsync(ready.version) || this.ready?.version !== ready.version)
        return;
      this.ready = this.ready.notified();
      await this.record.writeAsync(this.ready.toJson());
    }
    catch (error) {
      this.log(Resources.formatUpdateNotNotified(String(error)));
    }
  }

  private arm(): void {
    this.cancelTimer?.();
    this.cancelTimer = undefined;
    const startedAt = this.startedAt;
    if (Object.isUndefined(startedAt) || this.isStopped || this.choice === Resources.onRequestUpdateChecks
      || (this.choice === Resources.updateChecksAtStart && !Object.isUndefined(this.lastAutomatic)))
      return;
    const scheduled = Object.isUndefined(this.lastAutomatic) ? startedAt + Resources.firstUpdateCheckDelay : this.lastAutomatic + Resources.updateCheckInterval;
    const due = this.choice === Resources.automaticUpdateChecks && !Object.isUndefined(this.lastRequested)
      ? Math.max(scheduled, this.lastRequested + Resources.updateCheckInterval)
      : scheduled;
    this.cancelTimer = this.schedule(Math.max(0, due - this.now()), () => {
      this.cancelTimer = undefined;
      this.lastAutomatic = this.now();
      if (!this.current.isBusy && !this.isRestarting)
        void this.checkAsync(false);
      this.arm();
    });
  }

  private async checkAsync(isRequested: boolean): Promise<void> {
    const previous = this.current;
    this.look(new UpdateStatus(UpdateStateKind.Checking, null, null, previous.checkedAt, null, false));
    let isHeld: boolean;
    try {
      isHeld = await this.acquireAsync();
    }
    catch (error) {
      this.fail(previous, isRequested, error);
      return;
    }
    if (!isHeld) {
      const ready = this.shownReady;
      if (!Object.isUndefined(ready))
        this.showReady(ready, null, previous.checkedAt, isRequested ? Resources.updateCheckedElsewhere : this.current.reason);
      else
        this.set(isRequested ? new UpdateStatus(UpdateStateKind.Failed, null, null, previous.checkedAt, Resources.updateCheckedElsewhere, this.mustMove) : previous);
      return;
    }
    try {
      if (!this.isStopped)
        await this.checkHeldAsync(previous, isRequested);
    }
    finally {
      await this.releaseAsync();
    }
  }

  private acquireAsync(): Promise<boolean> {
    return this.takeLockTurnAsync(async () => {
      const isHeld = await this.lock.tryAcquireAsync();
      if (isHeld)
        this.lockHolds++;
      return isHeld;
    });
  }

  private async releaseAsync(): Promise<void> {
    await this.takeLockTurnAsync(async () => {
      this.lockHolds--;
      if (this.lockHolds === 0)
        await this.lock.releaseAsync().catch((error: unknown) => this.log(Resources.formatUpdateCheckNotReleased(String(error))));
      return this.lockHolds > 0;
    });
  }

  private takeLockTurnAsync(change: () => Promise<boolean>): Promise<boolean> {
    const turn = this.lockTurn.then(change);
    this.lockTurn = turn.catch(() => false);
    return turn;
  }

  private async checkHeldAsync(before: UpdateStatus, isRequested: boolean): Promise<void> {
    const found = await this.inspectRecordAsync();
    if (found === UpdateController.UNREAD) {
      this.fail(before, isRequested, Resources.updateRecordUnread);
      return;
    }
    const previous = found instanceof UpdateReadyRecord ? before : await this.forgetLostAsync(before);
    if (found instanceof UpdateReadyRecord && !this.mustMove) {
      if (!Object.isNull(this.readRefusal())) {
        this.adopt(found, previous.checkedAt);
        return;
      }
      if (Object.isUndefined(this.ready) || !UpdateVersion.isNewer(this.ready.version, found.version))
        this.adopt(found, previous.checkedAt);
      this.look(new UpdateStatus(UpdateStateKind.Checking, null, null, previous.checkedAt, null, false));
    }
    await this.tidyAsync(found);
    let version: string | null;
    try {
      version = await this.updater.checkAsync();
    }
    catch (error) {
      this.fail(previous, isRequested, error);
      return;
    }
    if (this.isStopped)
      return;
    const checkedAt = this.now();
    const ready = this.shownReady;
    if (!Object.isUndefined(ready)) {
      if (Object.isNull(version) || !UpdateVersion.isNewer(version, ready.version) || this.isRestarting)
        this.showReady(ready, null, checkedAt, isRequested ? null : this.current.reason);
      else
        await this.replaceReadyAsync(ready, version, checkedAt, isRequested);
      return;
    }
    const offered = found instanceof UpdateReadyRecord && (Object.isNull(version) || UpdateVersion.isNewer(found.version, version)) ? found.version : version;
    const refusal = this.readRefusal();
    if (Object.isNull(offered))
      this.set(new UpdateStatus(UpdateStateKind.UpToDate, null, null, checkedAt, null, false));
    else if (this.mustMove)
      this.set(new UpdateStatus(UpdateStateKind.Available, offered, null, checkedAt, null, true));
    else if (!Object.isNull(refusal))
      this.set(new UpdateStatus(UpdateStateKind.Failed, null, null, checkedAt, refusal, false));
    else
      await this.downloadAsync(offered, checkedAt);
  }

  private async forgetLostAsync(previous: UpdateStatus): Promise<UpdateStatus> {
    const ready = this.shownReady;
    if (Object.isUndefined(ready) || !Object.isNull(await this.locateAsync(ready)))
      return previous;
    this.ready = undefined;
    this.log(Resources.formatUpdateRecordDropped(Resources.updateFileChanged));
    this.set(new UpdateStatus(UpdateStateKind.Checking, null, null, previous.checkedAt, null, false));
    return new UpdateStatus(UpdateStateKind.UpToDate, null, null, previous.checkedAt, null, false);
  }

  private async tidyAsync(found: UpdateReadyRecord | string | null): Promise<void> {
    if (Object.isString(found) || [found, this.ready].some(t => t instanceof UpdateReadyRecord && this.isInHeldFolder(t)))
      return;
    await this.updater.dropHeldAsync();
  }

  private isInHeldFolder(record: UpdateReadyRecord): boolean {
    return record.file === this.updater.formatHeldPath(record.version);
  }

  private adopt(record: UpdateReadyRecord, checkedAt: number | null): void {
    if (this.mustMove) {
      this.set(new UpdateStatus(UpdateStateKind.Available, record.version, null, checkedAt, null, true));
      return;
    }
    const refusal = this.readRefusal();
    if (!Object.isNull(refusal)) {
      this.set(new UpdateStatus(UpdateStateKind.Failed, null, null, checkedAt, refusal, false));
      return;
    }
    this.ready = record;
    this.showReady(record, null, checkedAt, this.current.kind === UpdateStateKind.Ready ? this.current.reason : null);
  }

  private async replaceReadyAsync(ready: UpdateReadyRecord, version: string, checkedAt: number, isRequested: boolean): Promise<void> {
    this.replacing = this.replaceAsync(ready, version, checkedAt, isRequested);
    const isReplaced = await this.replacing;
    this.replacing = undefined;
    if (isReplaced)
      await this.notifyAsync();
  }

  private async replaceAsync(ready: UpdateReadyRecord, version: string, checkedAt: number, isRequested: boolean): Promise<boolean> {
    let record: UpdateReadyRecord;
    this.look(new UpdateStatus(UpdateStateKind.Downloading, version, null, checkedAt, null, false));
    try {
      const file = await this.updater.holdAsync(ready.version, ready.file);
      this.ready = ready.at(file);
      if (this.isRestarting || this.isStopped) {
        this.showReady(ready, null, checkedAt, this.current.reason);
        return false;
      }
      record = await this.fetchAsync(version, checkedAt);
    }
    catch (error) {
      if (!this.isStopped)
        this.showReady(ready, null, checkedAt, this.isRestarting ? this.current.reason : this.explainQuietly(error, isRequested));
      return false;
    }
    if (this.isStopped)
      return false;
    if (await this.keepAsync(record, checkedAt))
      await this.updater.dropHeldAsync();
    return true;
  }

  private explainQuietly(error: unknown, isRequested: boolean): string | null {
    const reason = this.explain(error);
    return isRequested ? Resources.formatNewerUpdateFailed(reason) : this.current.reason;
  }

  private async downloadAsync(version: string, checkedAt: number): Promise<void> {
    this.set(new UpdateStatus(UpdateStateKind.Downloading, version, null, checkedAt, null, false));
    let record: UpdateReadyRecord;
    try {
      record = await this.fetchAsync(version, checkedAt);
    }
    catch (error) {
      if (!this.isStopped)
        this.set(new UpdateStatus(UpdateStateKind.Failed, null, null, checkedAt, this.explain(error), false));
      return;
    }
    if (this.isStopped)
      return;
    if (await this.keepAsync(record, checkedAt))
      await this.updater.dropHeldAsync();
    await this.notifyAsync();
  }

  private async fetchAsync(version: string, checkedAt: number): Promise<UpdateReadyRecord> {
    let shown: number | null = null;
    const file = await this.updater.downloadAsync(version, t => {
      const progress = Math.min(Resources.maximumProgress, Math.max(0, t));
      if (progress === shown)
        return;
      shown = progress;
      this.look(new UpdateStatus(UpdateStateKind.Downloading, version, progress, checkedAt, null, false));
    });
    return new UpdateReadyRecord(version, file, await UpdateController.hashFileAsync(file), false, this.updater.readSignature(file));
  }

  private async keepAsync(record: UpdateReadyRecord, checkedAt: number): Promise<boolean> {
    this.ready = record;
    this.showReady(record, null, checkedAt, null);
    try {
      await this.record.writeAsync(record.toJson());
      return true;
    }
    catch (error) {
      this.log(Resources.formatUpdateNotRecorded(String(error)));
      return false;
    }
  }

  private look(status: UpdateStatus): void {
    const ready = this.shownReady;
    if (!Object.isUndefined(ready))
      this.showReady(ready, status, this.current.checkedAt, this.current.reason);
    else
      this.set(status);
  }

  private showReady(record: UpdateReadyRecord, next: UpdateStatus | null, checkedAt: number | null, reason: string | null): void {
    this.set(new UpdateStatus(UpdateStateKind.Ready, record.version, null, checkedAt, reason, false, next));
  }

  private async readRecordAsync(): Promise<UpdateReadyRecord | null> {
    const found = await this.inspectRecordAsync();
    if (!Object.isString(found))
      return found === UpdateController.UNREAD ? null : found;
    this.log(Resources.formatUpdateRecordDropped(found));
    await this.record.deleteAsync().catch((error: unknown) => this.log(Resources.formatUpdateRecordDropped(String(error))));
    return null;
  }

  private async inspectRecordAsync(): Promise<UpdateReadyRecord | string | typeof UpdateController.UNREAD | null> {
    try {
      const json = await this.openRecordAsync();
      if (Object.isNull(json) || json === UpdateController.UNREAD)
        return json;
      const record = UpdateReadyRecord.fromJson(json);
      if (!UpdateVersion.isNewer(record.version, this.currentVersion)) {
        await this.updater.dropPackageAsync(record.version);
        return Resources.formatUpdateInstalled(record.version);
      }
      if (!this.listPackagePaths(record.version).includes(record.file))
        return Resources.updateFileElsewhere;
      return await this.locateAsync(record) ?? Resources.updateFileChanged;
    }
    catch (error) {
      return String(error);
    }
  }

  private openRecordAsync(): Promise<JsonObject | typeof UpdateController.UNREAD | null> {
    return this.record.readAsync().catch((error: unknown) => {
      if (error instanceof JsonException)
        throw error;
      this.log(Resources.formatUpdateRecordUnread(String(error)));
      return UpdateController.UNREAD;
    });
  }

  private async locateAsync(record: UpdateReadyRecord): Promise<UpdateReadyRecord | null> {
    for (const file of this.listPackagePaths(record.version))
      if (await UpdateController.hashFileAsync(file).catch(() => null) === record.sha512)
        return record.at(file);
    return null;
  }

  private listPackagePaths(version: string): readonly string[] {
    return [this.updater.formatPackagePath(version), this.updater.formatHeldPath(version)];
  }

  private fail(previous: UpdateStatus, isRequested: boolean, error: unknown): void {
    const reason = this.explain(error);
    const ready = this.shownReady;
    if (!Object.isUndefined(ready)) {
      this.showReady(ready, null, previous.checkedAt, isRequested ? Resources.formatNewerUpdateFailed(reason) : this.current.reason);
      return;
    }
    this.set(isRequested
      ? new UpdateStatus(UpdateStateKind.Failed, null, null, previous.checkedAt, reason, this.mustMove)
      : new UpdateStatus(previous.kind, previous.version, null, previous.checkedAt, reason, previous.mustMove));
  }

  private explain(error: unknown): string {
    const isKnown = error instanceof UpdateException || error instanceof UpdateStopException || error instanceof UpdateHandoffException;
    this.log(Resources.formatUpdateFailed((isKnown ? UpdateController.withCause(error) : String(error)).trim().replace(Resources.lineBreaks, Resources.lineJoin)));
    return isKnown ? error.message : Resources.updateFailedUnexpectedly;
  }

  private set(status: UpdateStatus): void {
    if (this.isStopped)
      return;
    this.current = status;
    this.publish(status);
  }

  private static withCause(error: Error): string {
    if (Object.isUndefined(error.cause))
      return error.message;
    const cause = error.cause instanceof Error ? error.cause.message : String(error.cause);
    return error.message.includes(cause) ? error.message : Resources.formatFailureWithCause(error.message, cause);
  }
}
