/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { createServer, type Server, type Socket } from "node:net";
import path from "node:path";

import "@noldova/context.core";

import { TemporaryFolderFixture } from "../../src/testing/models/temporary-folder-fixture.js";

export class StuckReadFixture implements AsyncDisposable {
  private readonly folder: TemporaryFolderFixture;
  private readonly server: Server;
  private readonly sockets: Socket[] = [];

  public readonly file: string;

  private constructor(folder: TemporaryFolderFixture) {
    this.folder = folder;
    this.file = process.platform === "win32" ? `\\\\.\\pipe\\${path.basename(folder.path)}` : path.join(folder.path, "stuck");
    this.server = createServer(t => {
      this.sockets.push(t);
      t.on("error", () => undefined);
    });
  }

  public get importArguments(): readonly string[] {
    const source = `import { readFile } from "node:fs/promises"; import { isMainThread } from "node:worker_threads"; if (isMainThread) void readFile(${JSON.stringify(this.file)});`;
    return ["--import", `data:text/javascript,${encodeURIComponent(source)}`];
  }

  public static async createAsync(): Promise<StuckReadFixture> {
    const stuck = new StuckReadFixture(await TemporaryFolderFixture.createAsync("nol-stuck-"));
    if (process.platform === "win32")
      await once(stuck.server.listen(stuck.file), "listening");
    else
      execFileSync("mkfifo", [stuck.file]);
    return stuck;
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    for (const socket of this.sockets)
      socket.destroy();
    if (this.server.listening) {
      this.server.close();
      await once(this.server, "close");
    }
    await this.folder[Symbol.asyncDispose]();
  }
}
