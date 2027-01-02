/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { setEnvironmentData } from "node:worker_threads";

import { Resources } from "../../src/resources.js";
import { WaitFixture } from "./wait.fixture.js";

export class HeldWriterFixture implements Disposable {
  public static readonly REASON: string = "disk I/O error";
  private static readonly KEY: string = "held-writer";
  private static readonly WAIT_LIMIT_MILLISECONDS: number = 30_000;
  private static readonly ALWAYS: number = 1_000_000;
  private static readonly SCRIPT: string = [
    "{",
    "  const { DatabaseSync } = require('node:sqlite');",
    "  const { getEnvironmentData, workerData } = require('node:worker_threads');",
    "  const state = getEnvironmentData('held-writer');",
    "  const { exec } = DatabaseSync.prototype;",
    "  DatabaseSync.prototype.exec = function (statement) {",
    "    if (statement !== workerData.commit)",
    "      return exec.call(this, statement);",
    "    Atomics.store(state, 3, this.prepare('PRAGMA synchronous').get().synchronous);",
    "    Atomics.store(state, 6, this.prepare('PRAGMA fullfsync').get().fullfsync);",
    "    if (Atomics.load(state, 8) > 0)",
    "      Atomics.sub(state, 8, 1);",
    "    else if (Atomics.load(state, 0) === 1) {",
    "      Atomics.store(state, 1, 1);",
    "      Atomics.wait(state, 0, 1);",
    "      Atomics.store(state, 1, 0);",
    "    }",
    "    if (Atomics.load(state, 5) > 0)",
    "      Atomics.sub(state, 5, 1);",
    "    else if (Atomics.load(state, 2) > 0) {",
    "      Atomics.sub(state, 2, 1);",
    "      throw new Error('disk I/O error');",
    "    }",
    "    exec.call(this, statement);",
    "    Atomics.add(state, 4, 1);",
    "    if (Atomics.compareExchange(state, 7, 1, 0) === 1)",
    "      process.exit(0);",
    "  };",
    "}"
  ].join("\n");

  private readonly script: string = Resources.shellWriterScript;
  private readonly state: Int32Array = new Int32Array(new SharedArrayBuffer(9 * Int32Array.BYTES_PER_ELEMENT));

  public constructor() {
    setEnvironmentData(HeldWriterFixture.KEY, this.state);
    HeldWriterFixture.use(`${HeldWriterFixture.SCRIPT}\n${this.script}`);
  }

  public get isHeld(): boolean {
    return Atomics.load(this.state, 1) === 1;
  }

  public get synchronous(): number {
    return Atomics.load(this.state, 3);
  }

  public get flushesTheDrivesCache(): boolean {
    return Atomics.load(this.state, 6) === 1;
  }

  public get commits(): number {
    return Atomics.load(this.state, 4);
  }

  public hold(after: number = 0): void {
    Atomics.store(this.state, 8, after);
    Atomics.store(this.state, 0, 1);
  }

  public release(): void {
    Atomics.store(this.state, 0, 0);
    Atomics.notify(this.state, 0);
  }

  public fail(times: number = HeldWriterFixture.ALWAYS, after: number = 0): void {
    Atomics.store(this.state, 5, after);
    Atomics.store(this.state, 2, times);
  }

  public endAfterCommit(): void {
    Atomics.store(this.state, 7, 1);
  }

  public recover(): void {
    Atomics.store(this.state, 2, 0);
  }

  public waitUntilHeldAsync(): Promise<boolean> {
    return WaitFixture.untilAsync(() => this.isHeld, HeldWriterFixture.WAIT_LIMIT_MILLISECONDS, 1);
  }

  public waitForCommitsAsync(count: number): Promise<boolean> {
    return WaitFixture.untilAsync(() => this.commits >= count, HeldWriterFixture.WAIT_LIMIT_MILLISECONDS, 1);
  }

  public [Symbol.dispose](): void {
    this.recover();
    this.release();
    HeldWriterFixture.use(this.script);
    setEnvironmentData(HeldWriterFixture.KEY, undefined);
  }

  private static use(script: string): void {
    Object.defineProperty(Resources, "shellWriterScript", { value: script, configurable: true, enumerable: true, writable: true });
  }
}
