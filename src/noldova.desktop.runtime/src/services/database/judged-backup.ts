/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { DailyLoss } from "../../models/daily-loss.js";
import { Resources } from "../../resources.js";
import type { BackupFileName } from "./backup-file-name.js";
import type { KnownFile } from "./known-file.js";

export class JudgedBackup {
  public readonly name: BackupFileName;
  public readonly known: KnownFile;
  public readonly content: string | null;
  public readonly loss: DailyLoss | null;
  public readonly problem: string | null;
  public readonly isReleased: boolean;

  private constructor(name: BackupFileName, known: KnownFile, content: string | null, loss: DailyLoss | null, problem: string | null, isReleased: boolean) {
    this.name = name;
    this.known = known;
    this.content = content;
    this.loss = loss;
    this.problem = problem;
    this.isReleased = isReleased;
  }

  public static ofUnread(name: BackupFileName, known: KnownFile, problem: string): JudgedBackup {
    return new JudgedBackup(name, known, null, null, problem, false);
  }

  public static ofReplaced(name: BackupFileName, known: KnownFile): JudgedBackup {
    return new JudgedBackup(name, known, null, null, null, true);
  }

  public static ofCompared(name: BackupFileName, known: KnownFile, content: string, loss: DailyLoss, letGo: string | null): JudgedBackup {
    return new JudgedBackup(name, known, content, loss, null, letGo === Resources.formatHeldId(content, loss.id));
  }

  public get id(): string | null {
    return Object.isNull(this.content) || Object.isNull(this.loss) ? null : Resources.formatHeldId(this.content, this.loss.id);
  }

  public has(piece: string): boolean {
    return this.name.isProtected && this.loss?.pieces.includes(piece) === true;
  }

  public isNeededBeside(others: readonly JudgedBackup[]): boolean {
    return Object.isNull(this.loss) || this.loss.pieces.some(t => !others.some(u => u.has(t)));
  }

  public sharesPieceWith(other: JudgedBackup): boolean {
    return this.loss?.pieces.some(t => other.has(t)) === true;
  }
}
