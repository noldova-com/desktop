/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Writable } from "node:stream";

import "@noldova/context.core";

import { Resources } from "../../resources.js";
import type { BackupChecks } from "./backup-checks.js";
import type { BackupFileName } from "./backup-file-name.js";
import { KnownFile } from "./known-file.js";

export class DailyReading {
  public readonly name: BackupFileName;
  public readonly known: KnownFile;
  public readonly content: string | null;
  public readonly problem: string;

  private constructor(name: BackupFileName, known: KnownFile, content: string | null, problem: string) {
    this.name = name;
    this.known = known;
    this.content = content;
    this.problem = problem;
  }

  public static async readAsync(name: BackupFileName, file: string, checks: BackupChecks, signal: AbortSignal,
    diagnostics: Writable): Promise<DailyReading | null> {
    const known = await KnownFile.readAsync(file);
    if (Object.isNull(known))
      return null;
    const problem = await DailyReading.checkAsync(file, checks, signal, diagnostics);
    const content = Object.isNull(problem) ? await checks.digestAsync(file, signal) : null;
    signal.throwIfAborted();
    return new DailyReading(name, known, content, problem ?? Resources.heldNotRead);
  }

  private static async checkAsync(file: string, checks: BackupChecks, signal: AbortSignal, diagnostics: Writable): Promise<string | null> {
    try {
      const problem = await checks.checkCopyAsync(file, signal);
      if (Object.isNull(problem))
        return null;
      diagnostics.write(Resources.formatHeldBackupDamaged(file, problem));
      return Resources.heldDamaged;
    }
    catch {
      signal.throwIfAborted();
      return Resources.heldNotRead;
    }
  }
}
