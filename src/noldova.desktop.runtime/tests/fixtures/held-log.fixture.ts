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
    "  };",
    "  const { fdatasyncSync } = files;",
    "  files.fdatasyncSync = file => {",
    "    hold();",
    "    fdatasyncSync(file);",
    "  };",
    "  const { prepare } = DatabaseSync.prototype;",
    "  DatabaseSync.prototype.prepare = function (statement) {",
    "    if (statement.includes('wal_checkpoint'))",
    "      hold();",
    "    return prepare.call(this, statement);",
    "  };",
    "}"
  ].join("\n");

  private readonly script: string = Resources.shellLogScript;
  private readonly state: Int32Array = new Int32Array(new SharedArrayBuffer(2 * Int32Array.BYTES_PER_ELEMENT));

  public constructor() {
    setEnvironmentData(HeldLogFixture.KEY, this.state);
    HeldLogFixture.use(`${HeldLogFixture.SCRIPT}\n${this.script}`);
  }

  public get isHeld(): boolean {
    return Atomics.load(this.state, 0) === 1 && Atomics.load(this.state, 1) === 0;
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
