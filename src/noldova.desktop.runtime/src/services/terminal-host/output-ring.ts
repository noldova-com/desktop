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
  private isDirty: boolean = false;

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
    this.cleanFront();
  }

  public read(): OutputReplay {
    return new OutputReplay(this.chunks.join(String.empty), this.isCut);
  }

  private cutFront(): void {
    this.isCut = true;
    const text = this.chunks.splice(0, 1).join(String.empty);
    const bytes = Buffer.from(text, Resources.utf8Encoding);
    const excess = this.size - this.capacity;
    this.size -= bytes.length;
    const cut = excess >= bytes.length ? bytes.length : OutputRing.nextCharacter(bytes, excess);
    if (cut >= bytes.length) {
      this.isDirty = !text.endsWith(Resources.lineEnd);
      return;
    }
    this.isDirty = bytes.subarray(cut - 1, cut).toString(Resources.utf8Encoding) !== Resources.lineEnd;
    this.chunks.unshift(bytes.subarray(cut).toString(Resources.utf8Encoding));
    this.size += bytes.length - cut;
  }

  private cleanFront(): void {
    while (this.isDirty && this.chunks.length > 0) {
      const text = this.chunks.splice(0, 1).join(String.empty);
      this.size -= Buffer.byteLength(text, Resources.utf8Encoding);
      const start = OutputRing.findCleanStart(text);
      if (start < 0)
        continue;
      this.isDirty = false;
      const rest = text.slice(start);
      if (rest.length === 0)
        continue;
      this.chunks.unshift(rest);
      this.size += Buffer.byteLength(rest, Resources.utf8Encoding);
    }
  }

  private static nextCharacter(bytes: Buffer, start: number): number {
    let index = start;
    while (index < bytes.length && OutputRing.isContinuation(bytes.readUInt8(index)))
      index++;
    return index;
  }

  private static isContinuation(byte: number): boolean {
    return (byte & Resources.utf8ContinuationMask) === Resources.utf8ContinuationBits;
  }

  private static findCleanStart(text: string): number {
    const line = text.indexOf(Resources.lineEnd);
    const escape = text.indexOf(Resources.escapeCharacter);
    if (escape >= 0 && (line < 0 || escape <= line))
      return escape;
    return line < 0 ? -1 : line + Resources.lineEnd.length;
  }
}
