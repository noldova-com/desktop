/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readdir, readFile, rm } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { Writable } from "node:stream";

import { ProductInfo } from "../../models/product-info.js";
import { SystemErrorCode } from "../../models/system-error-code.js";
import { FilePresence } from "../files/file-presence.js";
import { ProcessSignals } from "../process/process-signals.js";
import { FolderCreation } from "../files/folder-creation.js";
import { Resources } from "../../resources.js";
import { DiagnosticRedactor } from "../diagnostics/diagnostic-redactor.js";
import { LogFile } from "../diagnostics/log-file.js";
import type { OwnershipLock } from "../ownership/ownership-lock.js";

export class RuntimeLog {
  private readonly file: LogFile;
  private readonly error: Writable;
  private isClosed: boolean = false;
  private hasFailed: boolean = false;
  private passedOn: unknown = undefined;

  public readonly diagnostics: Writable;

  private constructor(file: LogFile, error: Writable) {
    this.file = file;
    this.error = error;
    this.diagnostics = new Writable({
      decodeStrings: false,
      write: (chunk: string | Buffer, _encoding, callback) => {
        const text = chunk.toString();
        this.record(text.endsWith(Resources.lineSeparator) ? text.slice(0, -Resources.lineSeparator.length) : text);
        callback();
      }
    });
  }

  public static async openAsync(lock: OwnershipLock, ownStartLogName: string | null, now?: () => Date, error: Writable = process.stderr, homeFolder: string = homedir(),
    writeWait: number = Resources.logWriteWaitMilliseconds): Promise<RuntimeLog> {
    lock.requireHeld();
    const directory = lock.dataDirectory;
    await FolderCreation.createAsync(directory.logsFolder);
    const file = new LogFile(directory.runtimeLog, directory.previousRuntimeLog, new DiagnosticRedactor(homeFolder, [ProductInfo.current.name]), now, Resources.logSizeLimit, writeWait);
    file.open();
    const log = new RuntimeLog(file, error);
    const entries = new Set(await readdir(directory.logsFolder));
    const starts = new Set([...entries].map(t => t.endsWith(Resources.waitingSuffix) ? t.slice(0, -Resources.waitingSuffix.length) : t));
    const others = [...starts].filter(t => Resources.startLogNamePattern.test(t) && t !== ownStartLogName);
    await Promise.allSettled(others.map(t => RuntimeLog.removeAbandonedAsync(path.join(directory.logsFolder, t), entries.has(t))));
    return log;
  }

  public writeLine(text: string): void {
    if (this.isClosed || this.hasFailed)
      return;

    try {
      this.file.append(this.file.format(text));
    }
    catch (failure) {
      this.fail(failure);
    }
  }

  public async closeAsync(): Promise<void> {
    if (this.isClosed)
      return;

    this.isClosed = true;
    await new Promise<void>(resolve => this.diagnostics.end(resolve));
    await this.file.flushAsync();
    if (!Object.isUndefined(this.passedOn))
      throw this.passedOn;
  }

  private record(text: string): void {
    if (!this.hasFailed)
      void this.file.appendAsync(this.file.format(text)).catch((failure: unknown) => {
        try {
          this.fail(failure);
        }
        catch (error) {
          this.passedOn = error;
        }
      });
  }

  private static async removeAbandonedAsync(file: string, hasLog: boolean): Promise<void> {
    const marker = file + Resources.waitingSuffix;
    const owner = await FilePresence.unlessMissingAsync(readFile(marker, Resources.utf8Encoding));
    if (!Object.isNull(owner)) {
      if (!hasLog && owner === String.empty)
        return;
      const processId = Number(owner);
      if (Number.isInteger(processId) && processId > 0 && ProcessSignals.isRunning(processId))
        return;
      await rm(marker, { force: true });
    }
    if (hasLog)
      await rm(file);
  }

  private fail(failure: unknown): void {
    if (this.hasFailed)
      return;

    this.hasFailed = true;
    try {
      this.error.write(this.file.format(Resources.formatRuntimeLogUnavailable(String(failure))));
    }
    catch (error) {
      if (!SystemErrorCode.isAny(error, Resources.unwritableStreamCodes))
        throw error;
    }
  }
}
