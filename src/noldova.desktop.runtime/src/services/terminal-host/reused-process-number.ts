/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ProcessIdentity } from "@noldova/context.processes";

import type { RuntimeDiscovery } from "../../models/runtime-discovery.js";
import { Resources } from "../../resources.js";
import { ProcessExecutableReader } from "../process/process-executable.reader.js";

export class ReusedProcessNumber {
  private readonly executables: Pick<ProcessExecutableReader, "isSame" | "readImageAsync">;
  private readonly identities: Pick<typeof ProcessIdentity, "readAsync">;

  public constructor(executables: Pick<ProcessExecutableReader, "isSame" | "readImageAsync">, identities: Pick<typeof ProcessIdentity, "readAsync">) {
    this.executables = executables;
    this.identities = identities;
  }

  public static create(platform: string): ReusedProcessNumber {
    return new ReusedProcessNumber(ProcessExecutableReader.create(platform), ProcessIdentity);
  }

  public async isProvenAsync(record: RuntimeDiscovery, written: number): Promise<boolean> {
    try {
      const identity = await this.identities.readAsync(record.processId);
      if (Object.isUndefined(identity) || identity.startTime <= written + Resources.processStartMargin)
        return false;
      const program = await this.executables.readImageAsync(record.processId);
      return !Object.isNull(program) && !this.executables.isSame(program, record.executablePath);
    }
    catch {
      return false;
    }
  }
}
