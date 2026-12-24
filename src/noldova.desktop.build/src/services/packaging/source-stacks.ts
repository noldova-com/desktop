/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFileSync } from "node:fs";
import { SourceMap } from "node:module";
import { fileURLToPath } from "node:url";

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";

export class SourceStacks {
  private static readonly ENCODING: BufferEncoding = "utf8";
  private static readonly FRAME: RegExp = /(file:\/\/\S+?\.js):(\d+):(\d+)/gu;
  private static readonly FRAMES: RegExp = /^ {4}at .*$/gmu;
  private static readonly FRAME_PREFIX: string = "\n    at ";
  private static readonly MAP_EXTENSION: string = ".map";
  private static readonly UNNAMED: string = "<error>";

  private readonly maps: Map<string, SourceMap | null> = new Map();
  private readonly write: ErrorConstructor["prepareStackTrace"] | undefined;

  public constructor(write?: ErrorConstructor["prepareStackTrace"]) {
    this.write = write;
  }

  public static install(target: ErrorConstructor): void {
    const stacks = new SourceStacks(target.prepareStackTrace);
    target.prepareStackTrace = (error, sites) => stacks.format(error, sites);
  }

  public format(error: Error, sites: NodeJS.CallSite[]): string {
    const written = this.tryWrite(error, sites);
    const plain = Object.isString(written) ? written : SourceStacks.join(error, sites);
    try {
      return plain.replaceAll(SourceStacks.FRAMES, t =>
        t.replaceAll(SourceStacks.FRAME, (place: string, file: string, line: string, column: string) => this.locate(place, file, Number(line), Number(column))));
    }
    catch {
      return plain;
    }
  }

  private static join(error: Error, sites: readonly NodeJS.CallSite[]): string {
    return SourceStacks.describe(error) + sites.map(t => `${SourceStacks.FRAME_PREFIX}${String(t)}`).join(String.empty);
  }

  private static describe(error: unknown): string {
    try {
      return String(Error.prototype.toString.call(error));
    }
    catch {
      return SourceStacks.UNNAMED;
    }
  }

  private static readMap(file: string): SourceMap | null {
    try {
      const map = JsonReader.parse(readFileSync(fileURLToPath(`${file}${SourceStacks.MAP_EXTENSION}`), SourceStacks.ENCODING));
      return new SourceMap({
        file,
        version: map.readInteger("version"),
        sources: [...map.readStringArray("sources")],
        sourcesContent: [],
        names: [...map.readStringArray("names")],
        mappings: map.readString("mappings"),
        sourceRoot: String.empty
      });
    }
    catch {
      return null;
    }
  }

  private tryWrite(error: Error, sites: NodeJS.CallSite[]): unknown {
    try {
      return this.write?.(error, sites);
    }
    catch {
      return null;
    }
  }

  private locate(place: string, file: string, line: number, column: number): string {
    let map = this.maps.get(file);
    if (Object.isUndefined(map)) {
      this.maps.set(file, null);
      map = SourceStacks.readMap(file);
      this.maps.set(file, map);
    }
    if (Object.isNull(map))
      return place;
    const found = map.findEntry(line - 1, column - 1);
    return "originalSource" in found && Object.isString(found.originalSource) && "originalLine" in found && Object.isNumber(found.originalLine)
      && "originalColumn" in found && Object.isNumber(found.originalColumn)
      ? `${new URL(found.originalSource, file).href}:${found.originalLine + 1}:${found.originalColumn + 1}`
      : place;
  }
}
