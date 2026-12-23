/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { lstat, readdir, readFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";

import type { DailyLoss } from "../../models/daily-loss.js";
import { Resources } from "../../resources.js";
import { FilePresence } from "../files/file-presence.js";
import { OneStepFile } from "../files/one-step-file.js";
import { BackupFileName } from "./backup-file-name.js";

export class BackupHold {
  public readonly file: string;
  public readonly madeAt: string;
  public readonly size: number;
  public readonly isWhole: boolean;
  public readonly isLetGo: boolean;
  public readonly content: string;

  private readonly losses: readonly string[];
  private readonly pieces: readonly string[];
  private readonly letGo: string | null;

  private constructor(file: string, backup: BackupFileName, size: number, text: string, letGo: string | null) {
    this.file = file;
    this.madeAt = backup.moment.toISOString();
    this.size = size;
    this.isWhole = Resources.heldPattern.test(text);
    const known = this.isWhole ? text : Resources.formatHeld(Resources.heldUnreadable, [Resources.heldUnknownLoss], []);
    const [content, losses, ...pieces] = known.trimEnd().split(Resources.lineSeparator);
    this.content = String(content);
    this.losses = String(losses).split(Resources.recordSeparator);
    this.pieces = pieces;
    this.letGo = letGo?.trimEnd() ?? null;
    this.isLetGo = !Object.isNull(this.letGo) && this.isMeantBy(this.letGo);
  }

  public static async listAsync(folder: string, series: string): Promise<readonly BackupHold[]> {
    const names = await FilePresence.unlessMissingAsync(readdir(folder)) ?? [];
    const held = names.filter(t => names.includes(`${t}${Resources.heldSuffix}`)).map(t => BackupFileName.parse(t, series)).filter(t => !Object.isNull(t));
    const holds: BackupHold[] = [];
    for (const backup of held.sort((a, b) => a.compare(b))) {
      const file = path.join(folder, backup.name);
      const status = await FilePresence.unlessMissingAsync(lstat(file));
      const text = await BackupHold.readAsync(`${file}${Resources.heldSuffix}`);
      if (!Object.isNull(status) && !Object.isNull(text))
        holds.push(new BackupHold(file, backup, status.size, text, await BackupHold.readAsync(`${file}${Resources.letGoSuffix}`)));
    }
    return holds;
  }

  public static async writeAsync(file: string, previous: BackupHold | null, content: string, loss: DailyLoss | null): Promise<void> {
    const losses = previous?.listLosses(loss) ?? [loss?.id ?? Resources.heldUnknownLoss];
    await OneStepFile.replaceAsync(`${file}${Resources.heldSuffix}`, Resources.formatHeld(content, losses, loss?.pieces ?? []));
  }

  public static describeProblem(holds: readonly BackupHold[]): string | null {
    if (holds.some(t => !t.isCompared))
      return Resources.dailyBackupNotCompared;
    return holds.length > 0 ? Resources.dailyBackupOlderHeld : null;
  }

  public get id(): string {
    return Resources.formatHeldId(this.content, this.loss);
  }

  public get loss(): string {
    return String(this.losses[0]);
  }

  public get isCompared(): boolean {
    return this.loss !== Resources.heldUnknownLoss;
  }

  public isMeantBy(id: string): boolean {
    return this.losses.some(t => Resources.formatHeldId(this.content, t) === id);
  }

  public isStillLetGo(content: string, loss: DailyLoss | null): boolean {
    return this.listLosses(loss).some(t => Resources.formatHeldId(content, t) === this.letGo);
  }

  public isSameFileAs(id: string): boolean {
    return id.startsWith(Resources.formatHeldId(this.content, String.empty));
  }

  public letGoAsync(): Promise<void> {
    return OneStepFile.replaceAsync(`${this.file}${Resources.letGoSuffix}`, `${this.id}${Resources.lineSeparator}`);
  }

  private listLosses(loss: DailyLoss | null): readonly string[] {
    if (Object.isNull(loss))
      return [Resources.heldUnknownLoss];
    const isSmaller = this.isCompared && loss.pieces.every(t => this.pieces.includes(t));
    return [loss.id, ...isSmaller ? this.losses.filter(t => t !== loss.id) : []];
  }

  private static readAsync(file: string): Promise<string | null> {
    return FilePresence.unlessMissingAsync(readFile(file, Resources.utf8Encoding));
  }
}
