/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { setEnvironmentData } from "node:worker_threads";

import { Resources } from "../../src/resources.js";

export class HeldLogFixture implements Disposable {
  private static readonly KEY: string = "held-log";
  private static readonly SCRIPT: string = [
    "{",
    "  const files = require('node:fs');",
    "  const { DatabaseSync } = require('node:sqlite');",
    "  const state = require('node:worker_threads').getEnvironmentData('held-log');",
    "  const hold = () => {",
    "    Atomics.store(state, 0, 1);",
    "    Atomics.wait(state, 1, 0);",
    "    if (Atomics.load(state, 2) === 1)",
    "      throw new Error('disk I/O error');",
    "  };",
    "  const { fdatasyncSync } = files;",
    "  files.fdatasyncSync = file => {",
    "    hold();",
    "    fdatasyncSync(file);",
    "  };",
    "  const { prepare } = DatabaseSync.prototype;",
    "  DatabaseSync.prototype.prepare = function (statement) {",
    "    const prepared = prepare.call(this, statement);",
    "    if (!statement.includes('wal_checkpoint'))",
    "      return prepared;",
    "    hold();",
    "    return { get: () => {",
    "      const row = prepared.get();",
    "      Atomics.store(state, 3, 1);",
    "      return row;",
    "    } };",
    "  };",
    "}"
  ].join("\n");

  private readonly script: string = Resources.shellLogScript;
  private readonly state: Int32Array = new Int32Array(new SharedArrayBuffer(4 * Int32Array.BYTES_PER_ELEMENT));

  public constructor() {
    setEnvironmentData(HeldLogFixture.KEY, this.state);
    HeldLogFixture.use(`${HeldLogFixture.SCRIPT}\n${this.script}`);
  }

  public get isHeld(): boolean {
    return Atomics.load(this.state, 0) === 1 && Atomics.load(this.state, 1) === 0;
  }

  public get hasCopied(): boolean {
    return Atomics.load(this.state, 3) === 1;
  }

  public fail(): void {
    Atomics.store(this.state, 2, 1);
    this.release();
  }

  public release(): void {
    Atomics.store(this.state, 1, 1);
    Atomics.notify(this.state, 1);
  }

  public [Symbol.dispose](): void {
    this.release();
    HeldLogFixture.use(this.script);
    setEnvironmentData(HeldLogFixture.KEY, undefined);
  }

  private static use(script: string): void {
    Object.defineProperty(Resources, "shellLogScript", { value: script, configurable: true, enumerable: true, writable: true });
  }
}
