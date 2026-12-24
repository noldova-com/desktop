/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Resources } from "../../src/resources.js";

export class ReplacedTextFixture implements Disposable {
  private readonly name: "rewriteScript" | "vacuumStatement";
  private readonly before: string;

  public constructor(name: "rewriteScript" | "vacuumStatement", text: string) {
    this.name = name;
    this.before = Resources[name];
    this.use(text);
  }

  public [Symbol.dispose](): void {
    this.use(this.before);
  }

  private use(value: string): void {
    Object.defineProperty(Resources, this.name, { value, configurable: true, enumerable: true, writable: true });
  }
}
