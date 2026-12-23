/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { renameSync } from "node:fs";
import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";

import { RestoreState } from "../../enums/restore-state.js";
import { RestoreUnfinishedException } from "../../exceptions/restore-unfinished.exception.js";
import { Resources } from "../../resources.js";
import { FileFlush } from "../files/file-flush.js";
import { FilePresence } from "../files/file-presence.js";
import { FileRenamer } from "../files/file-renamer.js";
import { BackupFileName } from "./backup-file-name.js";

export class RestoreRequest {
  private static readonly STATES: readonly RestoreState[] = Object.values(RestoreState);

  public readonly backup: string;
  public readonly stamp: string;
  public readonly state: RestoreState;

  public constructor(backup: string, stamp: string, state: RestoreState = RestoreState.Asked) {
    this.backup = backup;
    this.stamp = stamp;
    this.state = state;
  }

  public static async readAsync(database: string): Promise<RestoreRequest | null> {
    const text = await FilePresence.unlessMissingAsync(readFile(RestoreRequest.locate(database), Resources.utf8Encoding));
    if (Object.isNull(text))
      return null;
    const match = Resources.restoreRequestPattern.exec(text);
    const state = RestoreRequest.STATES.find(t => t === match?.[3]);
    if (Object.isNull(match) || Object.isUndefined(state))
      throw new RestoreUnfinishedException(database);
    return new RestoreRequest(String(match[1]), String(match[2]), state);
  }

  public static isWaitingAsync(database: string): Promise<boolean> {
    return FilePresence.existsAsync(RestoreRequest.locate(database));
  }

  public get madeAt(): Date {
    return BackupFileName.parseStamp(String(Resources.backupStampPattern.exec(this.backup)?.[1]));
  }

  public withState(state: RestoreState): RestoreRequest {
    return new RestoreRequest(this.backup, this.stamp, state);
  }

  public async askAsync(database: string, confirm: () => void, accept: () => void): Promise<void> {
    if (await RestoreRequest.isUnderWayAsync(database)) {
      confirm();
      accept();
      return;
    }
    const temporary = await this.prepareAsync(database);
    try {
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

  public async writeAsync(
    database: string,
    renamer: FileRenamer = new FileRenamer(),
    flushFolderAsync: (folder: string) => Promise<void> = t => FileFlush.flushFolderAsync(t)): Promise<void> {
    await renamer.renameAsync(await this.prepareAsync(database), RestoreRequest.locate(database));
    await flushFolderAsync(path.dirname(database));
  }

  public static removeAsync(database: string): Promise<void> {
    return rm(RestoreRequest.locate(database), { force: true });
  }

  private static async isUnderWayAsync(database: string): Promise<boolean> {
    try {
      const request = await RestoreRequest.readAsync(database);
      return !Object.isNull(request) && request.state !== RestoreState.Asked && request.state !== RestoreState.Done;
    }
    catch (error) {
      if (error instanceof RestoreUnfinishedException)
        return false;
      throw error;
    }
  }

  private async prepareAsync(database: string): Promise<string> {
    const temporary = `${RestoreRequest.locate(database)}${Resources.temporarySuffix}`;
    await writeFile(temporary, Resources.formatRestoreRequest(this.backup, this.stamp, this.state), { mode: Resources.privateFileMode });
    await FileFlush.flushAsync(temporary);
    return temporary;
  }

  private static locate(database: string): string {
    return `${database}${Resources.restoreRequestSuffix}`;
  }
}
