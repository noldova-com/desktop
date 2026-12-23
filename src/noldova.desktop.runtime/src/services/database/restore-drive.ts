/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { BigIntStats } from "node:fs";
import { link, lstat, mkdir, open, readFile, rmdir, unlink } from "node:fs/promises";

import "@noldova/context.core";

import type { IRestoreDrive } from "../../interfaces/i-restore-drive.js";
import { SystemErrorCode } from "../../models/system-error-code.js";
import { Resources } from "../../resources.js";
import { FileFlush } from "../files/file-flush.js";
import { FilePresence } from "../files/file-presence.js";
import { HeldFileRetry } from "../files/held-file-retry.js";
import { OneStepFile } from "../files/one-step-file.js";
import { RestoreMark } from "./restore-mark.js";

export class RestoreDrive implements IRestoreDrive {
  public async identifyAsync(file: string): Promise<string | null> {
    const status = await RestoreDrive.readStatusAsync(file);
    return Object.isNull(status) ? null : RestoreMark.printOf(status);
  }

  public async findOriginAsync(file: string): Promise<string | null> {
    const status = await RestoreDrive.readStatusAsync(file);
    return Object.isNull(status) ? null : RestoreMark.originOf(status);
  }

  public readAsync(file: string): Promise<string | null> {
    return FilePresence.unlessMissingAsync(readFile(file, Resources.utf8Encoding));
  }

  public replaceAsync(file: string, text: string): Promise<void> {
    return OneStepFile.replaceAsync(file, text);
  }

  public async createAsync(file: string): Promise<string> {
    const handle = await open(file, Resources.exclusiveWriteFlag, Resources.privateFileMode);
    try {
      return RestoreMark.originOf(await handle.stat({ bigint: true }));
    }
    finally {
      await handle.close();
    }
  }

  public linkAsync(from: string, to: string): Promise<void> {
    return HeldFileRetry.runAsync(() => link(from, to));
  }

  public removeAsync(file: string, print: string, confirmAsync?: () => Promise<void>): Promise<void> {
    return HeldFileRetry.runAsync(async () => {
      await confirmAsync?.();
      if (await this.identifyAsync(file) === print)
        await unlink(file);
    });
  }

  public async createFolderAsync(folder: string): Promise<boolean> {
    try {
      await mkdir(folder, { mode: Resources.privateFolderMode });
      return true;
    }
    catch (error) {
      if (!SystemErrorCode.is(error, Resources.existingFileErrorCode))
        throw error;
      return false;
    }
  }

  public async removeEmptyFolderAsync(folder: string): Promise<void> {
    try {
      await rmdir(folder);
    }
    catch (error) {
      if (!SystemErrorCode.isAny(error, Resources.keptFolderErrorCodes))
        throw error;
    }
  }

  public flushFolderAsync(folder: string): Promise<void> {
    return FileFlush.flushFolderAsync(folder);
  }

  private static readStatusAsync(file: string): Promise<BigIntStats | null> {
    return FilePresence.unlessMissingAsync(lstat(file, { bigint: true }));
  }
}
