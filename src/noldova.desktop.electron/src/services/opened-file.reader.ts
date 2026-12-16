/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { constants } from "node:fs";
import { open } from "node:fs/promises";

import "@noldova/context.core";
import { type IPosixProcessAddon, NativeAddon } from "@noldova/desktop.runtime";

import type { IOpenedFileReader } from "../interfaces/i-opened-file.reader.js";
import type { IOpenedFileStart } from "../interfaces/i-opened-file-start.js";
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
    await using handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const storesNoPermissions = this.addon.expect(this.addon.load().storesNoPermissions?.(handle.fd), Object.isBoolean);
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(Resources.programMarkLength), 0, Resources.programMarkLength, 0);
    return { storesNoPermissions, bytes: buffer.subarray(0, bytesRead) };
  }
}
