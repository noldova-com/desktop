/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { FileHandle } from "node:fs/promises";

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";

import { OwnershipRecord } from "../../models/ownership-record.js";
import { Resources } from "../../resources.js";
import { FilePlace } from "../files/file-place.js";

export class HeldOwnershipRecord {
  private readonly file: string;
  private readonly handle: FileHandle;

  public readonly text: string;

  public constructor(file: string, handle: FileHandle, text: string) {
    this.file = file;
    this.handle = handle;
    this.text = text;
  }

  public get record(): OwnershipRecord | null {
    try {
      return OwnershipRecord.fromJson(JsonReader.parse(this.text).toJson());
    }
    catch {
      return null;
    }
  }

  public get isRuntimes(): boolean {
    return this.text === String.empty || !Object.isNull(this.record);
  }

  public canName(folder: string | null): boolean {
    return this.text === String.empty || this.record?.folder === folder;
  }

  public async emptyAsync(): Promise<void> {
    await this.handle.truncate();
    await this.handle.sync();
  }

  public async writeAsync(record: OwnershipRecord): Promise<void> {
    const bytes = Buffer.from(JSON.stringify(record.toJson()));
    for (let written = 0; written < bytes.byteLength;) {
      const { bytesWritten } = await this.handle.write(bytes, written, bytes.byteLength - written, written);
      if (bytesWritten === 0)
        throw new Error(Resources.recordNotWritten);
      written += bytesWritten;
    }
    await this.handle.sync();
  }

  public async isInPlaceAsync(): Promise<boolean> {
    return FilePlace.of(await this.handle.stat({ bigint: true })) === await FilePlace.readEntryAsync(this.file);
  }

  public closeAsync(): Promise<void> {
    return this.handle.close();
  }
}
