/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";
import type { Stats } from "node:fs";
import { constants, copyFile, link, lstat, readFile, rm, writeFile } from "node:fs/promises";
import { connect } from "node:net";
import path from "node:path";

import "@noldova/context.core";

import { DiscoveryUnreadableException } from "../../exceptions/discovery-unreadable.exception.js";
import { EndpointUnavailableException } from "../../exceptions/endpoint-unavailable.exception.js";
import { TerminalHostNameTakenException } from "../../exceptions/terminal-host-name-taken.exception.js";
import type { RuntimeDiscovery } from "../../models/runtime-discovery.js";
import { SystemErrorCode } from "../../models/system-error-code.js";
import type { TerminalHostOptions } from "../../models/terminal-host-options.js";
import { Resources } from "../../resources.js";
import { DiscoveryReader } from "../discovery/discovery.reader.js";
import { FilePresence } from "../files/file-presence.js";
import { FileRenamer } from "../files/file-renamer.js";
import { TerminalHostPlaces } from "./terminal-host-places.js";

export class TerminalHostNames {
  public static async requireUsableAsync(options: TerminalHostOptions, platform: string = process.platform): Promise<void> {
    await TerminalHostNames.hasRecordAsync(options, platform);
    if (platform !== Resources.windowsPlatform)
      await TerminalHostNames.readSocketAsync(options.socket);
  }

  public static async holdsForeignRecordAsync(options: TerminalHostOptions, platform: string = process.platform): Promise<boolean> {
    const record = await TerminalHostNames.findRecordAsync(options.discoveryFile, platform);
    return !Object.isNull(record) && !await TerminalHostPlaces.isRecordOfAsync(record, options, platform);
  }

  public static async publishAsync(options: TerminalHostOptions, text: string, platform: string): Promise<void> {
    const file = options.discoveryFile;
    const temporary = path.join(path.dirname(file), Resources.formatTemporaryName(path.basename(file), randomUUID()));
    await writeFile(temporary, text, { encoding: Resources.utf8Encoding, flag: Resources.exclusiveWriteFlag, mode: Resources.privateFileMode });
    try {
      if (await TerminalHostNames.hasRecordAsync(options, platform))
        await new FileRenamer().renameAsync(temporary, file);
      else
        await TerminalHostNames.placeAsync(temporary, file);
    }
    finally {
      await rm(temporary, { force: true });
    }
  }

  public static async withdrawAsync(file: string, text: string): Promise<void> {
    const found = await FilePresence.unlessMissingAsync(lstat(file));
    if (found?.isFile() === true && await FilePresence.unlessMissingAsync(readFile(file, Resources.utf8Encoding)) === text)
      await rm(file, { force: true });
  }

  public static async clearSocketAsync(socket: string): Promise<void> {
    const found = await TerminalHostNames.readSocketAsync(socket);
    if (Object.isNull(found))
      return;
    if (!await TerminalHostNames.isAbandonedAsync(socket))
      throw new EndpointUnavailableException();
    if ((await TerminalHostNames.readSocketAsync(socket))?.ino === found.ino)
      await rm(socket, { force: true });
  }

  public static async readSocketAsync(socket: string): Promise<Stats | null> {
    const found = await FilePresence.unlessMissingAsync(lstat(socket));
    if (!Object.isNull(found) && !found.isSocket())
      throw new TerminalHostNameTakenException(socket, found.isDirectory());
    return found;
  }

  private static async hasRecordAsync(options: TerminalHostOptions, platform: string): Promise<boolean> {
    const record = await TerminalHostNames.findRecordAsync(options.discoveryFile, platform);
    if (!Object.isNull(record) && !await TerminalHostPlaces.isRecordOfAsync(record, options, platform))
      throw new TerminalHostNameTakenException(options.discoveryFile, false);
    return !Object.isNull(record);
  }

  private static async findRecordAsync(file: string, platform: string): Promise<RuntimeDiscovery | null> {
    const found = await FilePresence.unlessMissingAsync(lstat(file));
    if (Object.isNull(found))
      return null;
    if (!found.isFile())
      throw new TerminalHostNameTakenException(file, found.isDirectory());
    try {
      return await DiscoveryReader.readFileAsync(file, platform);
    }
    catch (error) {
      throw error instanceof DiscoveryUnreadableException ? new TerminalHostNameTakenException(file, false) : error;
    }
  }

  private static async placeAsync(temporary: string, file: string): Promise<void> {
    try {
      try {
        await link(temporary, file);
      }
      catch (error) {
        if (SystemErrorCode.is(error, Resources.existingFileErrorCode))
          throw error;
        await copyFile(temporary, file, constants.COPYFILE_EXCL);
      }
    }
    catch (error) {
      if (!SystemErrorCode.is(error, Resources.existingFileErrorCode))
        throw error;
      throw new TerminalHostNameTakenException(file, (await FilePresence.unlessMissingAsync(lstat(file)))?.isDirectory() === true);
    }
  }

  private static isAbandonedAsync(socket: string): Promise<boolean> {
    return new Promise<boolean>(resolve => {
      const probe = connect(socket);
      const settle = (isAbandoned: boolean): void => {
        probe.destroy();
        resolve(isAbandoned);
      };
      probe.setTimeout(Resources.socketProbeTimeout, () => settle(false));
      probe.once(Resources.connectEvent, () => settle(false));
      probe.once(Resources.errorEvent, error => settle(SystemErrorCode.is(error, Resources.refusedConnectionCode)));
    });
  }
}
