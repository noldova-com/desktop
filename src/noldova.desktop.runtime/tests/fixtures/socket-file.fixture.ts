/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";
import { lstatSync, rmSync, type Stats, writeFileSync } from "node:fs";
import fs from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { Server, Socket } from "node:net";

import "@noldova/context.core";

type Method = (this: unknown, ...values: unknown[]) => unknown;

export class SocketFileFixture implements AsyncDisposable {
  private readonly lstat: typeof fs.lstat = fs.lstat;
  private readonly listen: unknown = Reflect.get(Server.prototype, "listen");
  private readonly connect: unknown = Reflect.get(Socket.prototype, "connect");
  private readonly pipes: Map<bigint, string> = new Map<bigint, string>();
  private readonly servers: Set<Server> = new Set<Server>();
  private readonly connections: Set<Socket> = new Set<Socket>();

  public constructor() {
    const { lstat, listen, connect } = this;
    const isWindows = process.platform === "win32";
    const add = (server: Server, file: string): string => this.add(server, file);
    const track = (server: Server): void => this.track(server);
    const find = (file: string): string | null => this.find(file);
    Reflect.set(Server.prototype, "listen", function (this: Server, ...values: unknown[]): unknown {
      const [file, ...others] = values;
      if (!Object.isString(file))
        return (listen as Method).apply(this, values);
      track(this);
      return (listen as Method).call(this, isWindows ? add(this, file) : file, ...others);
    });
    syncBuiltinESMExports();
    if (!isWindows)
      return;
    Reflect.set(fs, "lstat", async (target: string): Promise<Stats> => {
      const stats = await lstat(target);
      return this.pipes.has((await lstat(target, { bigint: true })).ino) ? Object.assign(stats, { isSocket: () => true, isFile: () => false }) : stats;
    });
    Reflect.set(Socket.prototype, "connect", function (this: Socket, ...values: unknown[]): unknown {
      const options = (Array.isArray(values[0]) ? values[0][0] : values[0]) as { path?: unknown };
      const pipe = Object.isString(options.path) ? find(options.path) : null;
      if (!Object.isNull(pipe)) {
        options.path = pipe;
        this.once("error", (error: NodeJS.ErrnoException) => {
          if (error.code === "ENOENT")
            error.code = "ECONNREFUSED";
        });
      }
      return (connect as Method).apply(this, values);
    });
    syncBuiltinESMExports();
  }

  public get listeningCount(): number {
    return [...this.servers].filter(t => t.listening).length;
  }

  public async closeAsync(): Promise<void> {
    const closed = [...this.servers].filter(t => t.listening).map(t => new Promise<void>(resolve => t.close(() => resolve())));
    for (const connection of this.connections)
      connection.destroy();
    await Promise.all(closed);
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    fs.lstat = this.lstat;
    Reflect.set(Server.prototype, "listen", this.listen);
    Reflect.set(Socket.prototype, "connect", this.connect);
    syncBuiltinESMExports();
    await this.closeAsync();
  }

  private track(server: Server): void {
    this.servers.add(server);
    server.on("connection", t => this.connections.add(t));
  }

  private add(server: Server, file: string): string {
    const pipe = `\\\\.\\pipe\\nol-socket-${randomUUID()}`;
    writeFileSync(file, String.empty, { flag: "wx" });
    const { ino } = lstatSync(file, { bigint: true });
    this.pipes.set(ino, pipe);
    server.once("close", () => {
      if (lstatSync(file, { bigint: true, throwIfNoEntry: false })?.ino === ino)
        rmSync(file);
    });
    return pipe;
  }

  private find(file: string): string | null {
    const found = lstatSync(file, { bigint: true, throwIfNoEntry: false });
    return Object.isUndefined(found) ? null : this.pipes.get(found.ino) ?? null;
  }
}
