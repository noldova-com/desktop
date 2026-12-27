/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Resources } from "../../src/resources.js";

export class RefusedThreadFixture implements Disposable {
  public static readonly REASON: string = "options.eval";

  private readonly name: "backgroundReadsScript" | "shellLogScript" | "shellWriterScript";
  private readonly script: string;

  public constructor(name: "backgroundReadsScript" | "shellLogScript" | "shellWriterScript") {
    this.name = name;
    this.script = Resources[name];
    this.use(null);
  }

  public [Symbol.dispose](): void {
    this.use(this.script);
  }

  private use(script: string | null): void {
    Object.defineProperty(Resources, this.name, { value: script, configurable: true, enumerable: true, writable: true });
  }
}
