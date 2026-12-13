/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { get as httpGet, type IncomingMessage } from "node:http";
import { get as httpsGet } from "node:https";
import { isIP } from "node:net";

import { Resources } from "../resources.js";

export class FaviconFetch {
  public readonly url: string;

  public constructor(url: string) {
    this.url = url;
  }

  public async readPinnedAsync(address: string, signal: AbortSignal): Promise<Uint8Array | null> {
    const get = new URL(this.url).protocol === Resources.secureIconScheme ? httpsGet : httpGet;
    const response = await new Promise<IncomingMessage>((resolve, reject) => {
      const family = isIP(address);
      get(this.url, {
        agent: false,
        signal,
        family,
        lookup: (_host, _options, answer) => answer(null, address, family)
      }, resolve).once(Resources.errorEvent, reject);
    });
    try {
      const status = Number(response.statusCode);
      if (!(status >= Resources.lowestFetchStatus && status <= Resources.lastSuccessfulStatus))
        return null;
      const parts: Buffer[] = [];
      let length = 0;
      for await (const part of response) {
        length += part.length;
        if (length > Resources.faviconByteLimit)
          return null;
        parts.push(part);
      }
      return Buffer.concat(parts);
    }
    finally {
      response.destroy();
    }
  }
}
