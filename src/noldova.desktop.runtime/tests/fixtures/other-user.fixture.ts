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
