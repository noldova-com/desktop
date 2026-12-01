/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentOutOfRangeException } from "@noldova/context.exceptions";

import { OutputReplay } from "../../models/output-replay.js";
import { Resources } from "../../resources.js";

export class OutputRing {
  private readonly capacity: number;
  private readonly chunks: string[] = [];
  private size: number = 0;
  private isCut: boolean = false;

  public constructor(capacity: number = Resources.terminalRingBytes) {
    ArgumentOutOfRangeException.throwIfNotPositiveInteger(capacity, Resources.capacityParameterName);

    this.capacity = capacity;
  }

  public get byteLength(): number {
    return this.size;
  }

  public append(data: string): void {
    if (data.length === 0)
      return;
    this.chunks.push(data);
    this.size += Buffer.byteLength(data, Resources.utf8Encoding);
    while (this.size > this.capacity)
      this.cutFront();
  }

  public read(): OutputReplay {
    return new OutputReplay(this.chunks.join(String.empty), this.isCut);
  }

  private cutFront(): void {
    this.isCut = true;
    const first = this.chunks[0] ?? String.empty;
    const bytes = Buffer.from(first, Resources.utf8Encoding);
    const excess = this.size - this.capacity;
    this.chunks.shift();
    this.size -= bytes.length;
    if (excess >= bytes.length)
      return;
    const rest = OutputRing.startClean(bytes.subarray(OutputRing.nextCharacter(bytes, excess)).toString(Resources.utf8Encoding));
    if (rest.length === 0)
      return;
    this.chunks.unshift(rest);
    this.size += Buffer.byteLength(rest, Resources.utf8Encoding);
  }

  private static nextCharacter(bytes: Buffer, start: number): number {
    let index = start;
    while (index < bytes.length && OutputRing.isContinuation(bytes[index] ?? 0))
      index++;
    return index;
  }

  private static isContinuation(byte: number): boolean {
    return (byte & Resources.utf8ContinuationMask) === Resources.utf8ContinuationBits;
  }

  private static startClean(text: string): string {
    const line = text.indexOf(Resources.lineEnd);
    const escape = text.indexOf(Resources.escapeCharacter);
    if (escape >= 0 && (line < 0 || escape <= line))
      return text.slice(escape);
    return line < 0 ? String.empty : text.slice(line + Resources.lineEnd.length);
  }
}
