/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { Readable } from "node:stream";

import "@noldova/context.core";
import { type IDailyBackupRepair, ProcessExit, type ProcessRequest } from "@noldova/desktop.runtime";

import type { IBackupCheck } from "../../src/interfaces/i-backup-check.js";
import type { IBackupCheckStarter } from "../../src/interfaces/i-backup-check-starter.js";
import { Resources } from "../../src/resources.js";
import { BackupRepairFixture } from "./backup-repair.fixture.js";

export class QuickBackupCheckFixture implements IBackupCheckStarter {
  public static readonly COMPARISON: string = "compare";
  private static readonly names: Map<string, readonly string[]> = new Map();
  private static readonly problems: Map<string, string> = new Map();

  public readonly started: string[] = [];
  public onStart: (what: string, file: string) => string | null = () => null;
  public beforeStartAsync: () => Promise<void> = () => Promise.resolve();

  public static createRepair(repairAsync?: IDailyBackupRepair["repairAsync"]): IDailyBackupRepair {
    return new BackupRepairFixture(QuickBackupCheckFixture.COMPARISON, repairAsync);
  }

  public static readNames(file: string): readonly string[] {
    const key = QuickBackupCheckFixture.digest(file);
    const names = QuickBackupCheckFixture.names.get(key) ?? QuickBackupCheckFixture.queryNames(file);
    QuickBackupCheckFixture.names.set(key, names);
    return names;
  }

  private static queryNames(file: string): readonly string[] {
    const database = new DatabaseSync(file, { readOnly: true });
    try {
      return database.prepare("SELECT name FROM items ORDER BY name").all().map(t => String(t["name"]));
    }
    finally {
      database.close();
    }
  }

  public async startAsync(_moduleId: string, request: ProcessRequest): Promise<IBackupCheck> {
    await this.beforeStartAsync();
    const [, script, first, second] = request.arguments;
    const what = script === QuickBackupCheckFixture.COMPARISON ? "compare" : script === Resources.backupCheckScript ? "check" : "digest";
    const file = String(second ?? first);
    this.started.push(what);
    return Promise.try(() => {
      const planned = this.onStart(what, file);
      if (planned === "fail")
        return QuickBackupCheckFixture.end(String(), 1);
      return QuickBackupCheckFixture.end(planned ?? QuickBackupCheckFixture.answer(what, String(first), file), 0);
    }).catch((error: unknown) => {
      if (error instanceof TypeError)
        throw error;
      return QuickBackupCheckFixture.end(String(error), 1);
    });
  }

  public static isSound(file: string): boolean {
    try {
      return QuickBackupCheckFixture.answer("check", String.empty, file) === Resources.integrityOk;
    }
    catch {
      return false;
    }
  }

  private static answer(what: string, copy: string, file: string): string {
    if (what === "digest")
      return QuickBackupCheckFixture.digest(file);
    if (what === "compare") {
      const present = QuickBackupCheckFixture.readNames(copy);
      return QuickBackupCheckFixture.readNames(file).filter(t => !present.includes(t)).join("\n");
    }
    const key = QuickBackupCheckFixture.digest(file);
    const problem = QuickBackupCheckFixture.problems.get(key) ?? QuickBackupCheckFixture.check(file);
    QuickBackupCheckFixture.problems.set(key, problem);
    return problem;
  }

  private static digest(file: string): string {
    return createHash("sha256").update(readFileSync(file)).digest("hex");
  }

  private static check(file: string): string {
    const database = new DatabaseSync(file, { readOnly: true });
    try {
      return database.prepare("PRAGMA integrity_check").all().map(t => String(t["integrity_check"])).join("\n");
    }
    finally {
      database.close();
    }
  }

  private static end(output: string, code: number): IBackupCheck {
    return { output: Readable.from(output.length === 0 ? [] : [output]), errors: Readable.from(code === 0 ? [] : ["Fixture ended"]), exited: Promise.resolve(new ProcessExit(code, null)) };
  }
}
