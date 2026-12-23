/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { DatabaseSync } from "node:sqlite";
import type { Writable } from "node:stream";

import "@noldova/context.core";

import type { ShellSaveKind } from "../../enums/shell-save-kind.js";
import type { IShellSaves } from "../../interfaces/i-shell-saves.js";
import type { ShellChange } from "../../models/shell-change.js";
import { ShellLog } from "./shell-log.js";
import { ShellWriter } from "./shell-writer.js";

export class ShellSaves implements IShellSaves {
  private readonly log: ShellLog;
  private readonly writer: ShellWriter;
  private isStarted: boolean = false;
  private isEnded: boolean = false;

  public constructor(connection: DatabaseSync, file: string, diagnostics: Writable) {
    this.log = new ShellLog(connection, file, diagnostics);
    this.writer = new ShellWriter(file, t => this.log.note(t));
  }

  public get hasEnded(): boolean {
    return this.isEnded;
  }

  public start(): void {
    if (this.isStarted || this.isEnded)
      return;
    this.isStarted = true;
    this.log.start();
    this.writer.start();
  }

  public note(): void {
    this.log.note(false);
  }

  public saveAsync(changes: readonly ShellChange[], kind: ShellSaveKind): Promise<string | null> {
    this.start();
    return this.writer.saveAsync(changes, kind);
  }

  public settledAsync(): Promise<void> {
    return this.writer.settledAsync();
  }

  public finishAsync(): Promise<void> {
    return this.writer.finishAsync();
  }

  public async endAsync(): Promise<void> {
    await this.writer.finishAsync();
    this.isEnded = true;
    await this.writer.endAsync();
    await this.log.endAsync();
  }
}
