/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { renameSync } from "node:fs";
import { rm, writeFile } from "node:fs/promises";
import type { Writable } from "node:stream";

import "@noldova/context.core";

import { RestoreState } from "../../enums/restore-state.js";
import { RestoreUnfinishedException } from "../../exceptions/restore-unfinished.exception.js";
import type { IRestoreDrive } from "../../interfaces/i-restore-drive.js";
import { DatabaseSet } from "../../models/database-set.js";
import { FoundSet } from "../../models/found-set.js";
import { Resources } from "../../resources.js";
import { FileFlush } from "../files/file-flush.js";
import { FilePresence } from "../files/file-presence.js";
import { FileRenamer } from "../files/file-renamer.js";
import { DatabaseFiles } from "./database-files.js";
import { RestoreDrive } from "./restore-drive.js";

export class RestoreRequest {
  private static readonly STATES: readonly RestoreState[] = Object.values(RestoreState);

  public readonly backup: string;
  public readonly stamp: string;
  public readonly state: RestoreState;
  public readonly origin: string | null;
  public readonly copy: string | null;
  public readonly old: DatabaseSet;
  public readonly damagedPlace: string | null;
  public readonly found: readonly FoundSet[];

  public constructor(backup: string, stamp: string, state: RestoreState = RestoreState.Asked, origin: string | null = null, copy: string | null = null,
    old: DatabaseSet = DatabaseSet.none, damagedPlace: string | null = null, found: readonly FoundSet[] = []) {
    this.backup = backup;
    this.stamp = stamp;
    this.state = state;
    this.origin = origin;
    this.copy = copy;
    this.old = old;
    this.damagedPlace = damagedPlace;
    this.found = [...found];
  }

  public static async readAsync(database: string, drive: IRestoreDrive = new RestoreDrive()): Promise<RestoreRequest | null> {
    const text = await drive.readAsync(RestoreRequest.locate(database));
    if (Object.isNull(text))
      return null;
    const match = Resources.restoreRequestPattern.exec(text);
    const state = RestoreRequest.STATES.find(t => t === match?.[3]);
    if (Object.isNull(match) || Object.isUndefined(state))
      throw new RestoreUnfinishedException(database);
    const request = new RestoreRequest(String(match[1]), String(match[2]), state, RestoreRequest.unlessEmpty(match[4]), RestoreRequest.unlessEmpty(match[5]),
      DatabaseSet.parse(String(match[6])), RestoreRequest.unlessEmpty(match[7]),
      String(match[8]).split(Resources.lineSeparator).filter(t => t.length > 0).map(t => FoundSet.parse(t)));
    if (request.isUnderWay && Object.isNull(request.copy))
      throw new RestoreUnfinishedException(database);
    return request;
  }

  public static isWaitingAsync(database: string): Promise<boolean> {
    return FilePresence.existsAsync(RestoreRequest.locate(database));
  }

  public static locate(database: string): string {
    return `${database}${Resources.restoreRequestSuffix}`;
  }

  public get isUnderWay(): boolean {
    return this.state !== RestoreState.Asked;
  }

  public askedAgain(backup: string = this.backup): RestoreRequest {
    return new RestoreRequest(backup, this.stamp, RestoreState.Asked, this.origin, this.isUnderWay ? null : this.copy, DatabaseSet.none, null, this.found);
  }

  public withOrigin(origin: string): RestoreRequest {
    return new RestoreRequest(this.backup, this.stamp, this.state, origin, null, this.old, this.damagedPlace, this.found);
  }

  public withCopy(copy: string | null): RestoreRequest {
    return new RestoreRequest(this.backup, this.stamp, this.state, this.origin, copy, this.old, this.damagedPlace, this.found);
  }

  public withFound(found: readonly FoundSet[]): RestoreRequest {
    return new RestoreRequest(this.backup, this.stamp, this.state, this.origin, this.copy, this.old, this.damagedPlace, found);
  }

  public moving(old: DatabaseSet, damagedPlace: string | null): RestoreRequest {
    return new RestoreRequest(this.backup, this.stamp, RestoreState.Moving, null, this.copy, old, damagedPlace, this.found);
  }

  public returning(): RestoreRequest {
    return new RestoreRequest(this.backup, this.stamp, RestoreState.Returning, this.origin, this.copy, this.old, this.damagedPlace, this.found);
  }

  public async askAsync(database: string, protectAsync: () => Promise<void>, confirm: () => void, accept: () => void, diagnostics: Writable): Promise<boolean> {
    let earlier: RestoreRequest | null = null;
    try {
      earlier = await RestoreRequest.readAsync(database);
    }
    catch (error) {
      if (!(error instanceof RestoreUnfinishedException))
        throw error;
      const present = await new DatabaseFiles(new RestoreDrive()).readAsync(database);
      if (!present.isEmpty && !present.hasDatabase) {
        diagnostics.write(Resources.formatRestoreNotReplaced(database));
        return false;
      }
    }
    if (earlier?.isUnderWay === true) {
      confirm();
      accept();
      return true;
    }
    await protectAsync();
    await (earlier?.askedAgain(this.backup) ?? this).publishAsync(database, confirm, accept);
    return true;
  }

  public writeAsync(database: string, drive: IRestoreDrive = new RestoreDrive()): Promise<void> {
    return drive.replaceAsync(RestoreRequest.locate(database), this.toString());
  }

  public toString(): string {
    const own = [this.backup, this.stamp, this.state, this.origin ?? String.empty, this.copy ?? String.empty, this.old, this.damagedPlace ?? String.empty];
    return [...own, ...this.found]
      .map(t => `${String(t)}${Resources.lineSeparator}`).join(String.empty);
  }

  private async publishAsync(database: string, confirm: () => void, accept: () => void): Promise<void> {
    const temporary = `${RestoreRequest.locate(database)}${Resources.temporarySuffix}`;
    await writeFile(temporary, this.toString(), { mode: Resources.privateFileMode });
    try {
      await FileFlush.flushAsync(temporary);
      await new FileRenamer((from, to) => {
        confirm();
        renameSync(from, to);
        accept();
        return Promise.resolve();
      }).renameAsync(temporary, RestoreRequest.locate(database));
    }
    finally {
      await rm(temporary, { force: true });
    }
  }

  private static unlessEmpty(text: string | undefined): string | null {
    return Object.isUndefined(text) || text.length === 0 ? null : text;
  }
}
