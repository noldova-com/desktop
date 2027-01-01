/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { crc32 } from "node:zlib";

export interface IZipEntry {
  readonly name: string;
  readonly content: string | Buffer;
  readonly mode?: number;
}

export class ZipArchiveFixture {
  public static readonly LINK_MODE: number = 0o120777;

  private static readonly FILE_MODE: number = 0o100644;
  private static readonly UNIX_MADE: number = 0x031e;
  private static readonly VERSION_NEEDED: number = 20;
  private static readonly LOCAL_LENGTH: number = 30;
  private static readonly CENTRAL_LENGTH: number = 46;
  private static readonly END_LENGTH: number = 22;

  public static create(entries: readonly IZipEntry[]): Buffer {
    const locals: Buffer[] = [];
    const centrals: Buffer[] = [];
    let offset = 0;
    for (const entry of entries) {
      const name = Buffer.from(entry.name);
      const content = Buffer.from(entry.content);
      const local = Buffer.alloc(ZipArchiveFixture.LOCAL_LENGTH);
      local.writeUInt32LE(0x04034b50, 0);
      local.writeUInt16LE(ZipArchiveFixture.VERSION_NEEDED, 4);
      ZipArchiveFixture.writeSizes(local, 14, name, content);
      const central = Buffer.alloc(ZipArchiveFixture.CENTRAL_LENGTH);
      central.writeUInt32LE(0x02014b50, 0);
      central.writeUInt16LE(ZipArchiveFixture.UNIX_MADE, 4);
      central.writeUInt16LE(ZipArchiveFixture.VERSION_NEEDED, 6);
      ZipArchiveFixture.writeSizes(central, 16, name, content);
      central.writeUInt32LE((entry.mode ?? ZipArchiveFixture.FILE_MODE) * 0x10000, 38);
      central.writeUInt32LE(offset, 42);
      locals.push(local, name, content);
      centrals.push(central, name);
      offset += local.length + name.length + content.length;
    }
    const directory = Buffer.concat(centrals);
    const end = Buffer.alloc(ZipArchiveFixture.END_LENGTH);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(entries.length, 8);
    end.writeUInt16LE(entries.length, 10);
    end.writeUInt32LE(directory.length, 12);
    end.writeUInt32LE(offset, 16);
    return Buffer.concat([...locals, directory, end]);
  }

  private static writeSizes(header: Buffer, start: number, name: Buffer, content: Buffer): void {
    header.writeUInt32LE(crc32(content), start);
    header.writeUInt32LE(content.length, start + 4);
    header.writeUInt32LE(content.length, start + 8);
    header.writeUInt16LE(name.length, start + 12);
  }
}
