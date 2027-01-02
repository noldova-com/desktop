/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";

import { BuildException } from "../../exceptions/build.exception.ts";
import type { IBackgroundProgramProbe } from "../../interfaces/i-background-program-probe.ts";
import type { ProcessResult } from "../../models/processes/process-result.ts";
import { Resources } from "../../resources.ts";
import type { StartedProcess } from "../processes/started-process.ts";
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
    let answer: string;
    try {
      answer = await PackagedBackgroundProgram.waitForAnswerAsync(probe, runtime);
    }
    catch (error) {
      if (await PackagedBackgroundProgram.endAsync(probe, runtime))
        throw error;
      throw new BuildException(`${String(error)}\n${Resources.formatSmokeBackgroundStillRunning(runtime.id, probe.limit)}`, new ExceptionOptions(error));
    }
    if (!await PackagedBackgroundProgram.endAsync(probe, runtime))
      throw new BuildException(Resources.formatSmokeBackgroundStillRunning(runtime.id, probe.limit));
    return answer;
  }

  private static async waitForAnswerAsync(probe: IBackgroundProgramProbe, runtime: StartedProcess): Promise<string> {
    let status = await PackagedBackgroundProgram.askAsync(probe);
    for (let poll = 1; !status.isSuccessful; poll++) {
      if (runtime.hasExited || poll > probe.polls)
        throw new BuildException(Resources.formatSmokeBackgroundNoAnswer(status.exitCode, status.text, await probe.readTailAsync()));
      await probe.pauseAsync();
      status = await PackagedBackgroundProgram.askAsync(probe);
    }
    const failure = await probe.findAddonFailureAsync();
    if (!Object.isUndefined(failure))
      throw new BuildException(Resources.formatSmokeBackgroundAddonFailed(failure));
    return status.output;
  }

  private static async endAsync(probe: IBackgroundProgramProbe, runtime: StartedProcess): Promise<boolean> {
    runtime.signal(Resources.killSignal);
    return await runtime.waitAsync(probe.limit);
  }

  private static askAsync(probe: IBackgroundProgramProbe): Promise<ProcessResult> {
    return probe.runAsync([Resources.backgroundCommandLineRole, ...Resources.smokeStatusArguments], Resources.smokeBackgroundEnvironment);
  }
}
