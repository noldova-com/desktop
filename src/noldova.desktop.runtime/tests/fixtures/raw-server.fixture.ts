/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type Server, type Socket, createServer } from "node:net";
import path from "node:path";

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";
import type { Endpoint } from "@noldova/desktop.runtime";

import { LocalEndpointFixture } from "./local-endpoint.fixture.js";
import { SocketFolderFixture } from "./socket-folder.fixture.js";

export class RawServerFixture implements AsyncDisposable {
  private readonly server: Server;
  private readonly folder: SocketFolderFixture;
  private readonly sockets: Set<Socket> = new Set();

  private readonly ended: PromiseWithResolvers<void> = Promise.withResolvers<void>();

  public received: number = 0;
  public readonly frames: string[] = [];
  public readonly endpoint: Endpoint;

  private constructor(server: Server, endpoint: Endpoint, folder: SocketFolderFixture) {
    this.server = server;
    this.folder = folder;
    this.endpoint = endpoint;
  }

  public static async startAsync(reply: (frame: string, index: number) => readonly string[] | null): Promise<RawServerFixture> {
    let fixture: RawServerFixture | null = null;
    const server = createServer(socket => {
      fixture?.sockets.add(socket);
      socket.setEncoding("utf8");
      let pending = String.empty;
      socket.on("data", (chunk: string) => {
        pending += chunk;
        if (!Object.isNull(fixture))
          fixture.received += chunk.length;
        let index = pending.indexOf("\n");
        while (index >= 0) {
          const frame = pending.slice(0, index);
          pending = pending.slice(index + 1);
          fixture?.frames.push(frame);
          const replies = reply(frame, (fixture?.frames.length ?? 1) - 1);
          if (Object.isNull(replies))
            socket.destroy();
          else
            for (const text of replies)
              socket.write(`${text}\n`);
          index = pending.indexOf("\n");
        }
      });
      socket.on("error", () => socket.destroy());
      socket.on("close", () => {
        fixture?.sockets.delete(socket);
        fixture?.ended.resolve();
      });
    });
    const folder = await SocketFolderFixture.createAsync("nol-raw-");
    fixture = new RawServerFixture(server, await LocalEndpointFixture.openAsync(server, path.join(folder.path, "raw.sock")), folder);
    return fixture;
  }

  public static readId(frame: string): string {
    return JsonReader.parse(frame).readString("id");
  }

  public closedAsync(): Promise<void> {
    return this.ended.promise;
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    for (const socket of this.sockets)
      socket.destroy();
    await new Promise<void>(resolve => this.server.close(() => resolve()));
    await this.folder[Symbol.asyncDispose]();
  }
}
