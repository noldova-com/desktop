/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type BigIntStats, constants } from "node:fs";
import { lstat, open } from "node:fs/promises";

import "@noldova/context.core";
import { type IPosixProcessAddon, NativeAddon } from "@noldova/desktop.runtime";

import type { IOpenedFileReader } from "../interfaces/i-opened-file.reader.js";
import type { IOpenedFileStart } from "../interfaces/i-opened-file-start.js";
import { OpenedFileStart } from "../models/opened-file-start.js";
import { Resources } from "../resources.js";

export class OpenedFileReader implements IOpenedFileReader {
  private readonly addon: NativeAddon<IPosixProcessAddon>;

  public constructor(addon: NativeAddon<IPosixProcessAddon>) {
    this.addon = addon;
  }

  public static create(): OpenedFileReader {
    return new OpenedFileReader(new NativeAddon<IPosixProcessAddon>(NativeAddon.locate(Resources.posixAddonFile), [Resources.storesNoPermissionsFunction]));
  }

  public async readAsync(file: string): Promise<IOpenedFileStart> {
    const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const before = await handle.stat({ bigint: true });
      const storesNoPermissions = this.addon.expect(this.addon.load().storesNoPermissions?.(handle.fd), Object.isBoolean);
      if (!storesNoPermissions)
        return new OpenedFileStart(storesNoPermissions, new Uint8Array(0), true);
      const { buffer, bytesRead } = await handle.read(Buffer.alloc(Resources.programMarkLength), 0, Resources.programMarkLength, 0);
      const isUnchanged = before.isFile() && OpenedFileReader.isSame(before, await handle.stat({ bigint: true }))
        && OpenedFileReader.isSame(before, await lstat(file, { bigint: true }));
      return new OpenedFileStart(storesNoPermissions, buffer.subarray(0, bytesRead), isUnchanged);
    }
    finally {
      await handle.close();
    }
  }

  private static isSame(first: BigIntStats, second: BigIntStats): boolean {
    return first.dev === second.dev && first.ino === second.ino && first.size === second.size && first.mtimeNs === second.mtimeNs && first.ctimeNs === second.ctimeNs;
  }
}
