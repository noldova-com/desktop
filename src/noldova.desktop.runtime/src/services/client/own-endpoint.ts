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
import { Endpoint } from "../../models/endpoint.js";
import { SystemErrorCode } from "../../models/system-error-code.js";
import { Resources } from "../../resources.js";

export class OwnEndpoint {
  public static async resolveAsync(published: string, socket: string, platform: string = process.platform): Promise<Endpoint> {
    if (platform === Resources.windowsPlatform)
      return Endpoint.parse(published);
    if (published.startsWith(Resources.tcpEndpointPrefix) || !path.posix.isAbsolute(published) || path.posix.basename(published) !== path.basename(socket)
      || await OwnEndpoint.isLinkAsync(socket))
      throw new EndpointRefusedException(published);
    return Endpoint.socket(socket);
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
