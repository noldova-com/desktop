/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type ChildProcessByStdio, spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import type { Readable, Writable } from "node:stream";

import "@noldova/context.core";

export class HeldFileFixture implements AsyncDisposable {
  private readonly holder: ChildProcessByStdio<Writable, Readable, null>;
  private readonly rm: typeof fs.rm = fs.rm;

  public readonly blocked: string[] = [];

  private constructor(holder: ChildProcessByStdio<Writable, Readable, null>, folder: string) {
    this.holder = holder;
    const { rm } = this;
    fs.rm = async (target, options) => {
      if (String(target) !== folder || this.holder.stdin.writableEnded)
        return rm(target, options);
      try {
        await rm(target, { recursive: options?.recursive, force: options?.force });
      }
      catch (error) {
        this.blocked.push(error instanceof Error && "code" in error ? String(error.code) : String(error));
      }
      this.release();
      return rm(target, options);
    };
    syncBuiltinESMExports();
  }

  public static async holdAsync(file: string, folder: string): Promise<HeldFileFixture> {
    const script = `$s = [System.IO.File]::Open('${file.replaceAll("'", "''")}', 'Open', 'Read', 'Read'); [Console]::Out.WriteLine('held'); [Console]::Out.Flush(); [Console]::In.ReadToEnd() | Out-Null; $s.Close()`;
    const holder = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { stdio: ["pipe", "pipe", "inherit"] });
    const answer = await Promise.race([once(holder.stdout, "data").then(t => String(t[0]).trim()), once(holder, "exit").then(t => `exited with ${String(t[0])}`)]);
    if (answer !== "held") {
      holder.stdin.end();
      throw new Error(`PowerShell did not hold ${file}: ${answer}`);
    }
    return new HeldFileFixture(holder, folder);
  }

  public release(): void {
    if (!this.holder.stdin.writableEnded)
      this.holder.stdin.end();
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    this.release();
    fs.rm = this.rm;
    syncBuiltinESMExports();
    if (Object.isNull(this.holder.exitCode) && Object.isNull(this.holder.signalCode))
      await once(this.holder, "exit");
  }
}
