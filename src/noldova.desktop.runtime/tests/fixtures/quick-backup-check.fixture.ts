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

import { type IDailyBackupRepair, ProcessExit, type ProcessRequest } from "@noldova/desktop.runtime";

import type { IBackupCheck } from "../../src/interfaces/i-backup-check.js";
import type { IBackupCheckStarter } from "../../src/interfaces/i-backup-check-starter.js";
import { Resources } from "../../src/resources.js";

export class QuickBackupCheckFixture implements IBackupCheckStarter {
  public static readonly COMPARISON: string = "compare";

  public readonly started: string[] = [];
  public onStart: (what: string, file: string) => string | null = () => null;

  public static createRepair(repairAsync: IDailyBackupRepair["repairAsync"] = () => Promise.resolve()): IDailyBackupRepair {
    return { script: QuickBackupCheckFixture.COMPARISON, repairAsync };
  }

  public static readNames(file: string): readonly string[] {
    const database = new DatabaseSync(file, { readOnly: true });
    try {
      return database.prepare("SELECT name FROM items ORDER BY name").all().map(t => String(t["name"]));
    }
    finally {
      database.close();
    }
  }

  public startAsync(_moduleId: string, request: ProcessRequest): Promise<IBackupCheck> {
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

  private static answer(what: string, copy: string, file: string): string {
    if (what === "digest")
      return createHash("sha256").update(readFileSync(file)).digest("hex");
    if (what === "compare") {
      const present = QuickBackupCheckFixture.readNames(copy);
      return QuickBackupCheckFixture.readNames(file).filter(t => !present.includes(t)).join("\n");
    }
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
