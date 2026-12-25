/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { pipeline } from "node:stream/promises";

import "@noldova/context.core";

import { UpdateNotStagedException } from "../exceptions/update-not-staged.exception.js";
import { Resources } from "../resources.js";

export class SquirrelFeed {
  public readonly url: string;
  public readonly headers: Record<string, string>;
  private readonly server: Server;

  private constructor(url: string, authorization: string, server: Server) {
    this.url = url;
    this.headers = { [Resources.authorizationHeader]: authorization, [Resources.cacheControlHeader]: Resources.noCache };
    this.server = server;
  }

  public static async openAsync(file: string, log: (text: string) => void): Promise<SquirrelFeed> {
    const size = (await stat(file)).size;
    const authorization = `${Resources.bearerPrefix}${SquirrelFeed.createSecret()}`;
    const path = `/${SquirrelFeed.createSecret()}${Resources.zipExtension}`;
    const server = createServer((request, response) => {
      if (request.url === path)
        void SquirrelFeed.sendAsync(response, file, size, log);
      else
        SquirrelFeed.answer(request, response, authorization, path);
    });
    server.listen(0, Resources.loopbackAddress);
    await once(server, Resources.listeningEvent);
    return new SquirrelFeed(SquirrelFeed.formatUrl(server.address()), authorization, server);
  }

  public static formatUrl(address: AddressInfo | string | null): string {
    if (Object.isNull(address) || Object.isString(address))
      throw new UpdateNotStagedException();
    return Resources.formatLoopbackUrl(address.port);
  }

  public close(): void {
    this.server.close();
    this.server.closeAllConnections();
  }

  private static answer(request: IncomingMessage, response: ServerResponse, authorization: string, path: string): void {
    if (request.url !== Resources.urlSeparator || request.headers.authorization !== authorization) {
      response.writeHead(Resources.notFoundStatus).end();
      return;
    }
    response.writeHead(Resources.lowestFetchStatus, { [Resources.contentTypeHeader]: Resources.jsonContentType });
    response.end(JSON.stringify({ [Resources.urlField]: `http://${request.headers.host}${path}` }));
  }

  private static async sendAsync(response: ServerResponse, file: string, size: number, log: (text: string) => void): Promise<void> {
    response.writeHead(Resources.lowestFetchStatus, { [Resources.contentTypeHeader]: Resources.zipContentType, [Resources.contentLengthHeader]: size });
    await pipeline(createReadStream(file), response).catch((error: unknown) => log(Resources.formatSquirrelFeedBroken(String(error))));
  }

  private static createSecret(): string {
    return randomBytes(Resources.squirrelFeedSecretLength).toString(Resources.hexEncoding);
  }
}
