/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { lstat } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";

import { EndpointRefusedException } from "../../exceptions/endpoint-refused.exception.js";
import { EndpointKind } from "../../enums/endpoint-kind.js";
import { Endpoint } from "../../models/endpoint.js";
import { SystemErrorCode } from "../../models/system-error-code.js";
import { Resources } from "../../resources.js";
import { FilePlace } from "../files/file-place.js";

export class OwnEndpoint {
  public static async resolveAsync(published: string, socket: string, platform: string = process.platform): Promise<Endpoint> {
    if (platform === Resources.windowsPlatform)
      return Endpoint.parse(published);
    if (!await OwnEndpoint.isPlaceAsync(published, socket, path.posix) || await OwnEndpoint.isLinkAsync(socket))
      throw new EndpointRefusedException(published);
    return Endpoint.socket(socket);
  }

  public static async isPlaceAsync(published: string, socket: string, paths: Pick<typeof path, "isAbsolute" | "basename" | "dirname"> = path): Promise<boolean> {
    return paths.isAbsolute(published) && paths.basename(published) === path.basename(socket)
      && await OwnEndpoint.isSameFolderAsync(paths.dirname(published), path.dirname(socket));
  }

  public static isPort(published: string): boolean {
    try {
      return Endpoint.parse(published).kind === EndpointKind.Tcp;
    }
    catch {
      return false;
    }
  }

  private static async isSameFolderAsync(published: string, own: string): Promise<boolean> {
    if (published === own)
      return true;
    const [place, ownPlace] = await Promise.all([published, own].map(t => FilePlace.readAsync(t).catch(() => null)));
    return Object.isString(place) && place === ownPlace;
  }

  private static async isLinkAsync(file: string): Promise<boolean> {
    try {
      return (await lstat(file)).isSymbolicLink();
    }
    catch (error) {
      if (SystemErrorCode.is(error, Resources.missingFileCode))
        return false;
      throw error;
    }
  }
}
