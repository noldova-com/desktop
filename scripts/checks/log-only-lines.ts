/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { StringDecoder } from "node:string_decoder";
import type { Writable } from "node:stream";

import "@noldova/context.core";

import { Resources } from "../resources.ts";

export class LogOnlyLines {
  private readonly target: Writable;
  private readonly isLogOnly: (line: string) => boolean;
  private readonly decoder: StringDecoder;
  private pending: string;

  public constructor(target: Writable, isLogOnly: (line: string) => boolean) {
    this.target = target;
    this.isLogOnly = isLogOnly;
    this.decoder = new StringDecoder(Resources.encoding);
    this.pending = String.empty;
  }

  public write(chunk: Buffer): void {
    const text = this.pending + this.decoder.write(chunk);
    const end = text.lastIndexOf(Resources.logLineEnd) + 1;
    this.pending = text.slice(end);
    this.forward(text.slice(0, end));
  }

  public end(): void {
    const rest = this.pending + this.decoder.end();
    this.pending = String.empty;
    this.forward(rest);
  }

  private forward(text: string): void {
    const kept = text.split(Resources.logOnlyLinePattern).filter(t => t.length > 0 && !this.isLogOnly(t)).join(String.empty);
    if (kept.length > 0)
      this.target.write(kept);
  }
}
