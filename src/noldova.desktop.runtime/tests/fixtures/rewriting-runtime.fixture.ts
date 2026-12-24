/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";

import "@noldova/context.core";

import { DisposableSavesFixture } from "./disposable-saves.fixture.js";
import { LoggedNotesFixture } from "./logged-notes.fixture.js";
import { ReplacedTextFixture } from "./replaced-text.fixture.js";

export class RewritingRuntimeFixture implements AsyncDisposable {
  public static readonly ENDLESS: string =
    "WITH RECURSIVE numbers (number) AS (SELECT 1 UNION ALL SELECT number + 1 FROM numbers) INSERT INTO lengths SELECT number FROM numbers";

  private readonly child: ChildProcess;

  public constructor(file: string) {
    this.child = spawn(process.execPath, [fileURLToPath(import.meta.url), file], { stdio: ["ignore", "inherit", "inherit"], windowsHide: true });
  }

  public async killAsync(): Promise<void> {
    const ended = once(this.child, "exit");
    this.child.kill("SIGKILL");
    await ended;
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    if (Object.isNull(this.child.exitCode) && Object.isNull(this.child.signalCode))
      await this.killAsync();
  }

  public static async runAsync(file: string): Promise<void> {
    const notes = new LoggedNotesFixture(file);
    notes.add();
    const saves = new DisposableSavesFixture(notes);
    saves.start();
    using _ = new ReplacedTextFixture("vacuumStatement", RewritingRuntimeFixture.ENDLESS);
    await saves.eraseDeletedAsync();
  }
}

if (import.meta.main)
  await RewritingRuntimeFixture.runAsync(String(process.argv[2]));
