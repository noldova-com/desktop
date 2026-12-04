/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Writable } from "node:stream";
import timers from "node:timers/promises";

import { BuildException } from "../../exceptions/build.exception.ts";
import type { ISmokeCopy } from "../../interfaces/i-smoke-copy.ts";
import { Resources } from "../../resources.ts";

export class SmokeCopyEnding {
  private readonly output: Writable;
  private readonly readTailAsync: (logs: readonly string[]) => Promise<string>;

  public constructor(output: Writable, readTailAsync: (logs: readonly string[]) => Promise<string>) {
    this.output = output;
    this.readTailAsync = readTailAsync;
  }

  public async requireAsync(copy: ISmokeCopy, moment: string, log: string): Promise<void> {
    for (let poll = 1; await copy.isPresentAsync(); poll++) {
      if (poll > Resources.smokeKillPolls)
        throw new BuildException(Resources.formatSmokeCopyLingered(moment, copy.items, await this.readTailAsync([log])));
      await timers.setTimeout(Resources.smokePollInterval);
    }
    this.output.write(Resources.formatSmokeCopyEnded(moment));
  }
}
