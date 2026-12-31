/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFile, spawnSync } from "node:child_process";

import "@noldova/context.core";
import { Skip } from "@noldova/context.testing";

export class OtherUserFixture {
  private static readonly SUDO: string = "/usr/bin/sudo";
  private static readonly USERS: readonly string[] = ["noldova-other", "nobody"];
  private static readonly LIMIT_MILLISECONDS: number = 20_000;
  private static readonly CLIENT: string = [
    "const request = require(\"node:fs\").readFileSync(0, \"utf8\");",
    "const socket = require(\"node:net\").connect(process.argv[1]);",
    "let text = \"\";",
    "socket.setEncoding(\"utf8\");",
    "socket.on(\"connect\", () => socket.write(request));",
    "socket.on(\"data\", chunk => { text += chunk; });",
    "socket.on(\"error\", error => process.stderr.write(String(error)));",
    "socket.on(\"close\", () => process.stdout.write(text));",
    "setTimeout(() => socket.destroy(), 10000).unref();"
  ].join(" ");

  private static readonly SERVER: string = [
    "const [socketPath] = process.argv.slice(1);",
    "const server = require(\"node:net\").createServer(socket => {",
    "let count = 0;",
    "socket.on(\"data\", chunk => { count += chunk.length; });",
    "socket.on(\"error\", error => process.stderr.write(String(error)));",
    "socket.on(\"close\", () => { process.stdout.write(String(count)); server.close(); });",
    "});",
    "server.listen(socketPath, () => { require(\"node:fs\").chmodSync(socketPath, 0o666); process.stdout.write(\"\\n\"); });",
    "setTimeout(() => process.exit(1), 10000).unref();"
  ].join(" ");

  public static readonly user: string | null = OtherUserFixture.find();

  public static available(): (value: Function) => void {
    return Object.isNull(OtherUserFixture.user) ? Skip("needs another account that sudo -n can run Node as") : () => undefined;
  }

  public static exchangeAsync(socketPath: string, text: string): Promise<string> {
    const answer = Promise.withResolvers<string>();
    const client = execFile(OtherUserFixture.SUDO, [...OtherUserFixture.asOther(String(OtherUserFixture.user)), "-e", OtherUserFixture.CLIENT, socketPath],
      { timeout: OtherUserFixture.LIMIT_MILLISECONDS }, (error, stdout, stderr) => {
        if (Object.isNull(error))
          answer.resolve(stdout);
        else
          answer.reject(new Error(`The other account's client failed: ${error.message}\n${stderr}`));
      });
    client.stdin?.end(text);
    return answer.promise;
  }

  public static async serveAsync(socketPath: string): Promise<{ readonly received: Promise<number> }> {
    const listening = Promise.withResolvers<void>();
    const received = Promise.withResolvers<number>();
    const server = execFile(OtherUserFixture.SUDO, [...OtherUserFixture.asOther(String(OtherUserFixture.user)), "-e", OtherUserFixture.SERVER, socketPath],
      { timeout: OtherUserFixture.LIMIT_MILLISECONDS }, (error, stdout, stderr) => {
        if (Object.isNull(error))
          received.resolve(Number(stdout));
        else {
          const failure = new Error(`The other account's server failed: ${error.message}\n${stderr}`);
          listening.reject(failure);
          received.reject(failure);
        }
      });
    server.stdout?.once("data", () => listening.resolve());
    await Promise.race([listening.promise, received.promise]);
    return { received: received.promise };
  }

  private static find(): string | null {
    if (process.platform === "win32")
      return null;
    return OtherUserFixture.USERS.find(t => spawnSync(OtherUserFixture.SUDO, [...OtherUserFixture.asOther(t), "-e", String.empty],
      { stdio: "ignore", timeout: OtherUserFixture.LIMIT_MILLISECONDS }).status === 0) ?? null;
  }

  private static asOther(user: string): readonly string[] {
    return ["-n", "-u", user, "-H", process.execPath];
  }
}
