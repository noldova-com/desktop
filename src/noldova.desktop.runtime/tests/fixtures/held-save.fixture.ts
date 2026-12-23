/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";

export class HeldSaveFixture {
  public static readonly CHANNEL: string = "nol-held-save";
  public static readonly FLUSHED: string = "flushed";

  private static readonly HOLD_MILLISECONDS: number = 1_600;

  private readonly hold: string;
  private readonly flushed: string;

  private constructor(folder: string) {
    this.hold = path.join(folder, "hold-save.cjs");
    this.flushed = path.join(folder, "held-save");
  }

  public get requireArguments(): readonly string[] {
    return ["--require", this.hold];
  }

  public static async createAsync(folder: string): Promise<HeldSaveFixture> {
    const save = new HeldSaveFixture(folder);
    await writeFile(save.hold, [
      "const fs = require('node:fs');",
      "const { BroadcastChannel, isMainThread } = require('node:worker_threads');",
      "const flush = fs.fdatasyncSync;",
      "if (!isMainThread)",
      "  fs.fdatasyncSync = file => {",
      `    const channel = new BroadcastChannel(${JSON.stringify(HeldSaveFixture.CHANNEL)});`,
      "    channel.postMessage(null);",
      `    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ${HeldSaveFixture.HOLD_MILLISECONDS});`,
      "    channel.close();",
      "    flush(file);",
      `    fs.writeFileSync(${JSON.stringify(save.flushed)}, ${JSON.stringify(HeldSaveFixture.FLUSHED)});`,
      "  };"
    ].join("\n"));
    return save;
  }

  public readAsync(): Promise<string> {
    return readFile(this.flushed, "utf8");
  }
}
