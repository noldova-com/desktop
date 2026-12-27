/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Resources } from "../../src/resources.js";

export class FailingReadThreadFixture implements Disposable {
  private static readonly FAILURE: string = [
    "const { StatementSync } = require('node:sqlite');",
    "const { all } = StatementSync.prototype;",
    "StatementSync.prototype.all = function () {",
    "  StatementSync.prototype.all = all;",
    "  throw Object.assign(new Error('disk I/O error'), { code: 'ERR_SQLITE_ERROR', errcode: 266, errstr: 'disk I/O error' });",
    "};"
  ].join("\n");

  private readonly script: string = Resources.backgroundReadsScript;

  public constructor() {
    this.use(`{\n${FailingReadThreadFixture.FAILURE}\n}\n${this.script}`);
  }

  public [Symbol.dispose](): void {
    this.use(this.script);
  }

  private use(script: string): void {
    Object.defineProperty(Resources, "backgroundReadsScript", { value: script, configurable: true, enumerable: true, writable: true });
  }
}
