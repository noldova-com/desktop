/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import type { ElectronApplication } from "@playwright/test";

import type { MainProcessFixture } from "./main-process.fixture.ts";

export class LockedCookiesFixture {
  private readonly file: string;

  private constructor(file: string) {
    this.file = file;
  }

  public static async prepareAsync(mainProcess: MainProcessFixture, prepareAsync?: (application: ElectronApplication) => Promise<void>): Promise<LockedCookiesFixture> {
    const file = path.join(await mainProcess.application.evaluate(({ app }) => app.getPath("sessionData")), "Partitions", "pages.main", "Cookies");
    await mainProcess.prepareStartsAsync(async t => {
      await prepareAsync?.(t);
      await t.evaluate(({ safeStorage }) => {
        safeStorage.encryptStringAsync = () => Promise.reject(new Error("The key was refused."));
      });
    });
    return new LockedCookiesFixture(file);
  }

  public get path(): string {
    return this.file;
  }

  public lock(): void {
    const database = new DatabaseSync(this.file);
    try {
      database.prepare("UPDATE cookies SET value = '', encrypted_value = ?").run(Buffer.from("v11 no key of this test opens it"));
    }
    finally {
      database.close();
    }
  }
}
