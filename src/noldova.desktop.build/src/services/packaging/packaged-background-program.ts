/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { BuildException } from "../../exceptions/build.exception.ts";
import type { IBackgroundProgramProbe } from "../../interfaces/i-background-program-probe.ts";
import { Resources } from "../../resources.ts";
import { ProgramGate } from "./program-gate.ts";

export class PackagedBackgroundProgram {
  public static async verifyAsync(probe: IBackgroundProgramProbe): Promise<string> {
    for (const refused of Resources.smokeBackgroundRefused) {
      const result = await probe.runAsync(refused);
      if (result.exitCode !== ProgramGate.REFUSED)
        throw new BuildException(Resources.formatSmokeBackgroundNotRefused(refused, result.exitCode, result.text));
    }
    const host = await probe.runAsync([Resources.backgroundTerminalHostRole]);
    if (host.exitCode !== Resources.smokeBackgroundUsageExitCode)
      throw new BuildException(Resources.formatSmokeBackgroundHostFailed(host.exitCode, host.text));
    const runtime = await probe.startAsync([Resources.backgroundRuntimeRole]);
    try {
      for (let poll = 1; ; poll++) {
        const status = await probe.runAsync([Resources.backgroundCommandLineRole, ...Resources.smokeStatusArguments], Resources.smokeBackgroundEnvironment);
        if (status.isSuccessful) {
          const failure = await probe.findAddonFailureAsync();
          if (!Object.isUndefined(failure))
            throw new BuildException(Resources.formatSmokeBackgroundAddonFailed(failure));
          return status.output;
        }
        if (runtime.hasExited || poll > probe.polls)
          throw new BuildException(Resources.formatSmokeBackgroundNoAnswer(status.exitCode, status.text, await probe.readTailAsync()));
        await probe.pauseAsync();
      }
    }
    finally {
      runtime.signal(Resources.killSignal);
      await runtime.waitAsync(probe.limit);
    }
  }
}
