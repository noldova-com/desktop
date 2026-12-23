/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";
import type { Writable } from "node:stream";

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";

import { RestoreState } from "../../enums/restore-state.js";
import { RestoreUnfinishedException } from "../../exceptions/restore-unfinished.exception.js";
import { RuntimeException } from "../../exceptions/runtime.exception.js";
import type { IRestoreDrive } from "../../interfaces/i-restore-drive.js";
import type { IRestoreSource } from "../../interfaces/i-restore-source.js";
import { DatabaseSet } from "../../models/database-set.js";
import { FoundSet } from "../../models/found-set.js";
import { RestoreOutcome } from "../../models/restore-outcome.js";
import { Resources } from "../../resources.js";
import { DatabaseFiles } from "./database-files.js";
import { RestoreRequest } from "./restore-request.js";

export class RestoreSteps {
  private readonly file: string;
  private readonly source: IRestoreSource;
  private readonly signal: AbortSignal;
  private readonly diagnostics: Writable;
  private readonly drive: IRestoreDrive;
  private readonly files: DatabaseFiles;
  private request: RestoreRequest;
  private isCopySound: boolean = false;
  private isRestored: boolean = false;
  private settled: DatabaseSet = DatabaseSet.none;
  private reservedPlace: string | null = null;

  public constructor(file: string, request: RestoreRequest, source: IRestoreSource, signal: AbortSignal, diagnostics: Writable, drive: IRestoreDrive) {
    this.file = file;
    this.request = request;
    this.source = source;
    this.signal = signal;
    this.diagnostics = diagnostics;
    this.drive = drive;
    this.files = new DatabaseFiles(drive);
  }

  public async runAsync(): Promise<RestoreOutcome> {
    const failure = this.request.state === RestoreState.Returning ? new RestoreUnfinishedException(this.file) : await this.tryRestoreAsync();
    if (this.request.state === RestoreState.Returning)
      await this.returnAsync();
    this.isRestored = Object.isNull(failure);
    this.settled = this.isRestored ? this.copy : this.request.state === RestoreState.Asked ? await this.files.readAsync(this.file) : this.request.old;
    this.diagnostics.write(this.isRestored
      ? Resources.formatDatabaseRestored(this.file, this.request.backup, this.damagedFolder)
      : Resources.formatDatabaseNotRestored(this.file, this.request.backup, String(failure)));
    return new RestoreOutcome(failure, await this.listFoundAsync());
  }

  public async finishAsync(): Promise<void> {
    if (this.isRestored)
      await this.source.protectAsync(this.request.backup);
    else if (!Object.isNull(this.damagedFolder))
      await this.drive.removeEmptyFolderAsync(this.damagedFolder);
    const request = RestoreRequest.locate(this.file);
    const print = await this.drive.identifyAsync(request);
    if (!Object.isNull(print))
      await this.drive.removeAsync(request, print, () => this.requireSettledAsync());
    await this.drive.flushFolderAsync(path.dirname(this.file));
    if (!(await this.files.readAsync(this.file)).equals(this.settled)) {
      await this.enterAsync(this.request);
      throw new RestoreUnfinishedException(this.file, new ExceptionOptions(Resources.restoredFilesUnknown));
    }
    if (this.isRestored)
      await this.releaseBackupAsync();
  }

  private async releaseBackupAsync(): Promise<void> {
    try {
      await this.source.releaseAsync(this.request.backup);
    }
    catch (error) {
      this.diagnostics.write(Resources.formatBackupNotReleased(this.request.backup, String(error)));
    }
  }

  private async requireSettledAsync(): Promise<void> {
    if (!(await this.files.readAsync(this.file)).equals(this.settled))
      throw new RestoreUnfinishedException(this.file, new ExceptionOptions(Resources.restoredFilesUnknown));
  }

  private get damagedFolder(): string | null {
    return Object.isNull(this.request.damagedPlace) ? null : path.dirname(this.locate(this.request.damagedPlace));
  }

  private get copy(): DatabaseSet {
    return DatabaseSet.ofDatabase(this.request.copy);
  }

  private async tryRestoreAsync(): Promise<unknown> {
    try {
      if (this.request.state === RestoreState.Asked)
        await this.stageAsync();
      await this.replaceAsync();
      return null;
    }
    catch (error) {
      if (this.signal.aborted || error instanceof RestoreUnfinishedException)
        throw error;
      if (this.request.state !== RestoreState.Asked) {
        await this.enterAsync(this.request.returning());
        return error;
      }
      await this.discardOwnCopyAsync();
      await this.clearAsync([Resources.copyPlace]);
      if (!Object.isNull(this.reservedPlace))
        await this.drive.removeEmptyFolderAsync(path.dirname(this.locate(this.reservedPlace)));
      if (!(await this.files.readAsync(this.file)).hasDatabase)
        throw new RestoreUnfinishedException(this.file, new ExceptionOptions(error));
      return error;
    }
  }

  private async stageAsync(): Promise<void> {
    const copy = this.locate(Resources.copyPlace);
    await this.discardOwnCopyAsync();
    await this.clearAsync([Resources.copyPlace]);
    await this.source.protectAsync(this.request.backup);
    await this.source.requireSpaceAsync(this.request.backup);
    const origin = await this.drive.createAsync(copy);
    await this.enterAsync(this.request.withOrigin(origin));
    await this.source.fillAsync(this.request.backup, copy, origin);
    const made = (await this.files.readAsync(copy)).find(String.empty);
    if (await this.drive.findOriginAsync(copy) !== origin)
      throw new RuntimeException(Resources.restoredCopyUnknown);
    await this.enterAsync(this.request.withCopy(made));
    await this.checkCopyAsync(copy);
    const old = await this.files.readAsync(this.file);
    this.reservedPlace = old.isEmpty ? null : await this.reserveAsync(Resources.damagedPlace);
    await this.drive.flushFolderAsync(path.dirname(this.file));
    await this.enterAsync(this.request.moving(old, this.reservedPlace));
  }

  private async discardOwnCopyAsync(): Promise<void> {
    const copy = this.locate(Resources.copyPlace);
    const print = await this.drive.identifyAsync(copy);
    if (Object.isNull(print))
      return;
    const isOwn = Object.isNull(this.request.copy) ? await this.drive.findOriginAsync(copy) === this.request.origin : print === this.request.copy;
    if (isOwn)
      await this.drive.removeAsync(copy, print);
  }

  private async replaceAsync(): Promise<void> {
    await this.clearAsync(this.places);
    const copy = this.locate(Resources.copyPlace);
    const isInPlace = this.copy.isWithin(await this.files.readAsync(this.file));
    if (isInPlace)
      await this.moveOldAsync();
    if (!this.isCopySound)
      await this.checkCopyAsync(isInPlace ? this.file : copy);
    await this.moveOldAsync();
    await this.files.moveAsync(this.copy, copy, this.file);
    await this.requireInPlaceAsync(this.copy);
  }

  private async checkCopyAsync(file: string): Promise<void> {
    await this.requireCopyAsync(file);
    await this.source.checkAsync(file);
    await this.requireCopyAsync(file);
    this.isCopySound = true;
  }

  private async requireCopyAsync(file: string): Promise<void> {
    const present = await this.files.readAsync(file);
    if (!present.hasDatabase || !present.equals(this.copy))
      throw new RuntimeException(Resources.restoredCopyUnknown);
  }

  private async moveOldAsync(): Promise<void> {
    if (!Object.isNull(this.request.damagedPlace))
      await this.files.moveAsync(this.request.old, this.file, this.locate(this.request.damagedPlace));
  }

  private async returnAsync(): Promise<void> {
    await this.clearAsync(this.places);
    for (const place of [Resources.livePlace, Resources.copyPlace])
      await this.files.removeAsync(this.copy, this.locate(place));
    const old = this.request.old;
    const aside = Object.isNull(this.request.damagedPlace) ? null : this.locate(this.request.damagedPlace);
    const present = [await this.files.readAsync(this.file), Object.isNull(aside) ? DatabaseSet.none : await this.files.readAsync(aside)];
    if (Object.isNull(aside) || !old.hasDatabase || !old.isWithin(...present)) {
      if (!Object.isNull(aside))
        await this.files.moveAsync(old, this.file, aside);
      await this.enterAsync(this.request.askedAgain());
      throw new RestoreUnfinishedException(this.file, new ExceptionOptions(Resources.restoreWithoutDatabase));
    }
    await this.files.moveAsync(old, aside, this.file, true);
    await this.requireInPlaceAsync(old);
  }

  private async requireInPlaceAsync(files: DatabaseSet): Promise<void> {
    if (!(await this.files.readAsync(this.file)).equals(files))
      throw new RuntimeException(Resources.restoredFilesUnknown);
  }

  private async clearAsync(places: readonly string[]): Promise<void> {
    for (const found of this.request.found)
      await this.settleFoundAsync(found);
    for (const place of places) {
      const foreign = (await this.files.readAsync(this.locate(place))).without(...this.listKnown(place));
      if (foreign.isEmpty)
        continue;
      const found = new FoundSet(await this.reserveAsync(Resources.foundPlace), [place], foreign);
      await this.enterAsync(this.request.withFound([...this.request.found, found]));
      await this.moveFoundAsync(found);
    }
  }

  private async settleFoundAsync(found: FoundSet): Promise<void> {
    if (!await this.isWaitingAsync(found))
      return;
    if ((await this.files.readAsync(this.locate(found.place))).isWithin(found.files)) {
      await this.moveFoundAsync(found);
      return;
    }
    const moved = new FoundSet(await this.reserveAsync(Resources.foundPlace), [...found.sources, found.place], found.files);
    await this.enterAsync(this.request.withFound(this.request.found.map(t => t === found ? moved : t)));
    await this.moveFoundAsync(moved);
  }

  private async isWaitingAsync(found: FoundSet): Promise<boolean> {
    for (const source of found.sources)
      if (await this.holdsAnyAsync(source, found.files))
        return true;
    return false;
  }

  private async holdsAnyAsync(place: string, files: DatabaseSet): Promise<boolean> {
    const present = await this.files.readAsync(this.locate(place));
    return !present.without(files).equals(present);
  }

  private async moveFoundAsync(found: FoundSet): Promise<void> {
    const target = this.locate(found.place);
    for (const source of found.sources)
      await this.files.moveAsync(found.files, this.locate(source), target);
    this.diagnostics.write(Resources.formatFoundFilesMoved(this.file, path.dirname(target)));
  }

  private async listFoundAsync(): Promise<readonly string[]> {
    const folders: string[] = [];
    for (const found of this.request.found)
      for (const place of [...found.sources.filter(t => t.startsWith(Resources.foundPlace)), found.place])
        if (!(await this.files.readAsync(this.locate(place))).isEmpty)
          folders.push(path.dirname(this.locate(place)));
    return folders;
  }

  private get places(): readonly string[] {
    const damaged = this.request.damagedPlace;
    return [Resources.livePlace, Resources.copyPlace, ...Object.isNull(damaged) ? [] : [damaged]];
  }

  private listKnown(place: string): readonly DatabaseSet[] {
    if (place === Resources.copyPlace)
      return [this.copy];
    return place === Resources.livePlace ? [this.request.old, this.copy] : [this.request.old];
  }

  private async reserveAsync(kind: string): Promise<string> {
    for (let attempt = 1; ; attempt++) {
      const place = Resources.formatNumberedPlace(kind, attempt);
      if (this.request.found.some(t => t.place === place))
        continue;
      const folder = path.dirname(this.locate(place));
      await this.drive.removeEmptyFolderAsync(folder);
      if (await this.drive.createFolderAsync(folder))
        return place;
    }
  }

  private async enterAsync(request: RestoreRequest): Promise<void> {
    try {
      await request.writeAsync(this.file, this.drive);
    }
    catch (error) {
      throw new RestoreUnfinishedException(this.file, new ExceptionOptions(error));
    }
    this.request = request;
  }

  private locate(place: string): string {
    if (place === Resources.livePlace)
      return this.file;
    if (place === Resources.copyPlace)
      return Resources.formatRestoringName(this.file, this.request.stamp);
    return path.join(Resources.formatRestoreFolder(this.file, place, this.request.stamp), path.basename(this.file));
  }
}
