/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type ChildProcessByStdio, spawn } from "node:child_process";
import { once } from "node:events";
import type { Readable } from "node:stream";

import "@noldova/context.core";

export class HeldFileFixture implements AsyncDisposable {
  private readonly holder: ChildProcessByStdio<null, Readable, null>;

  private constructor(holder: ChildProcessByStdio<null, Readable, null>) {
    this.holder = holder;
  }

  public static async holdAsync(file: string, heldFor: number): Promise<HeldFileFixture> {
    const script = `$s = [System.IO.File]::Open('${file.replaceAll("'", "''")}', 'Open', 'Read', 'Read'); [Console]::Out.WriteLine('held'); [Console]::Out.Flush(); Start-Sleep -Milliseconds ${heldFor}; $s.Close()`;
    const holder = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { stdio: ["ignore", "pipe", "inherit"] });
    const fixture = new HeldFileFixture(holder);
    const answer = await Promise.race([once(holder.stdout, "data").then(t => String(t[0]).trim()), once(holder, "exit").then(t => `exited with ${String(t[0])}`)]);
    if (answer !== "held")
      throw new Error(`PowerShell did not hold ${file}: ${answer}`);
    return fixture;
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    if (Object.isNull(this.holder.exitCode) && Object.isNull(this.holder.signalCode))
      await once(this.holder, "exit");
  }
}
