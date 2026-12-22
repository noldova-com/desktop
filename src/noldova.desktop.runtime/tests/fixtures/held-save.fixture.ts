/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";

export class HeldSaveFixture {
  public static readonly CHANNEL: string = "nol-held-save";
  public static readonly FLUSHED: string = "flushed";

  private static readonly HOLD_MILLISECONDS: number = 4_000;

  private readonly file: string;

  public constructor(folder: string) {
    this.file = path.join(folder, "held-save");
  }

  public get importArguments(): readonly string[] {
    const source = [
      "import fs from \"node:fs\";",
      "import { BroadcastChannel, isMainThread } from \"node:worker_threads\";",
      "const flush = fs.fdatasyncSync;",
      "if (!isMainThread)",
      "  fs.fdatasyncSync = file => {",
      `    const channel = new BroadcastChannel(${JSON.stringify(HeldSaveFixture.CHANNEL)});`,
      "    channel.postMessage(null);",
      `    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ${HeldSaveFixture.HOLD_MILLISECONDS});`,
      "    channel.close();",
      "    flush(file);",
      `    fs.writeFileSync(${JSON.stringify(this.file)}, ${JSON.stringify(HeldSaveFixture.FLUSHED)});`,
      "  };"
    ].join("\n");
    return ["--import", `data:text/javascript,${encodeURIComponent(source)}`];
  }

  public readAsync(): Promise<string> {
    return readFile(this.file, "utf8");
  }
}
