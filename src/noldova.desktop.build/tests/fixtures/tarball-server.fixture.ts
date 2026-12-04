/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";

import "@noldova/context.core";

export class TarballServerFixture implements AsyncDisposable {
  public readonly url: string;
  private readonly server: Server;
  private count: number = 0;

  private constructor(server: Server, url: string) {
    this.server = server;
    this.url = url;
  }

  public static answeringAsync(status: number, body: Buffer): Promise<TarballServerFixture> {
    return TarballServerFixture.startAsync([], status, body);
  }

  public static inTurnAsync(answers: readonly ((request: IncomingMessage, response: ServerResponse) => void)[]): Promise<TarballServerFixture> {
    return TarballServerFixture.startAsync(answers, 429, Buffer.alloc(0));
  }

  private static async startAsync(answers: readonly ((request: IncomingMessage, response: ServerResponse) => void)[], status: number, body: Buffer):
    Promise<TarballServerFixture> {
    const server = createServer();
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    const port = Object.isNull(address) || Object.isString(address) ? 0 : address.port;
    const fixture = new TarballServerFixture(server, `http://127.0.0.1:${port}`);
    server.on("request", (request: IncomingMessage, response: ServerResponse) => fixture.answer(answers, status, body, request, response));
    return fixture;
  }

  public requests(): number {
    return this.count;
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    this.server.closeAllConnections();
    this.server.close();
    await once(this.server, "close");
  }

  private answer(answers: readonly ((request: IncomingMessage, response: ServerResponse) => void)[], status: number, body: Buffer, request: IncomingMessage,
    response: ServerResponse): void {
    const answer = answers[this.count];
    this.count++;
    if (!Object.isUndefined(answer)) {
      answer(request, response);
      return;
    }
    response.statusCode = status;
    response.end(body);
  }
}
