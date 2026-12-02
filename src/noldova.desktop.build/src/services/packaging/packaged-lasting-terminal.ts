/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";
import { JsonReader } from "@noldova/context.json";

import { BuildException } from "../../exceptions/build.exception.ts";
import type { ILastingTerminalProbe } from "../../interfaces/i-lasting-terminal-probe.ts";
import { Resources } from "../../resources.ts";

export class PackagedLastingTerminal {
  public static async verifyAsync(probe: ILastingTerminalProbe): Promise<string> {
    const program = PackagedLastingTerminal.readNumber(await PackagedLastingTerminal.runAsync(probe, Resources.smokeLastingStartArguments), Resources.smokeLastingProcessIdField);
    const host = await probe.readHostIdAsync();
    if (Object.isNull(host) || !probe.isRunning(host) || !probe.isRunning(program))
      throw new BuildException(Resources.formatSmokeLastingNotHeld(program, host));
    const runtime = await probe.readRuntimeIdAsync();
    if (Object.isNull(runtime))
      throw new BuildException(Resources.smokeLastingNoRuntime);
    probe.kill(runtime);
    const replacement = await PackagedLastingTerminal.waitAsync(probe, async () => {
      const found = await probe.readRuntimeIdAsync();
      return !Object.isNull(found) && found !== runtime && probe.isRunning(found) ? found : null;
    }, Resources.formatSmokeLastingNotReplaced(runtime));

    const output = await PackagedLastingTerminal.runAsync(probe, Resources.smokeLastingAttachArguments);
    let attachedProgram: number;
    let replay: string;
    let live: string;
    try {
      const attached = JsonReader.parse(output);
      attachedProgram = attached.readNumber(Resources.smokeLastingProcessIdField);
      replay = attached.readString(Resources.smokeLastingReplayField);
      live = attached.readString(Resources.smokeLastingLiveField);
    }
    catch (error) {
      throw new BuildException(Resources.formatSmokeLastingUnreadable(output), new ExceptionOptions(error));
    }
    const hostAfter = await probe.readHostIdAsync();
    if (hostAfter !== host || !probe.isRunning(host) || attachedProgram !== program
      || !replay.includes(Resources.smokeLastingBeforeAnswer) || !live.includes(Resources.smokeLastingAfterAnswer))
      throw new BuildException(Resources.formatSmokeLastingNotReached(program, host, hostAfter, output));
    await PackagedLastingTerminal.runAsync(probe, Resources.smokeLastingStopArguments);
    await PackagedLastingTerminal.waitAsync(probe, async () => probe.isRunning(program) ? null : program, Resources.formatSmokeLastingNotStopped(program));
    return Resources.formatSmokeLastingHeld(program, host, runtime, replacement);
  }

  private static async runAsync(probe: ILastingTerminalProbe, commandArguments: readonly string[]): Promise<string> {
    const result = await probe.runAsync(commandArguments);
    if (!result.isSuccessful)
      throw new BuildException(Resources.formatSmokeLastingCommandFailed(commandArguments, result.exitCode, result.text));
    return result.output;
  }

  private static readNumber(output: string, field: string): number {
    try {
      return JsonReader.parse(output).readNumber(field);
    }
    catch (error) {
      throw new BuildException(Resources.formatSmokeLastingUnreadable(output), new ExceptionOptions(error));
    }
  }

  private static async waitAsync(probe: ILastingTerminalProbe, findAsync: () => Promise<number | null>, failure: string): Promise<number> {
    const started = probe.now();
    for (;;) {
      const found = await findAsync();
      if (!Object.isNull(found))
        return found;
      if (probe.now() - started >= probe.limit)
        throw new BuildException(failure);
      await probe.pauseAsync();
    }
  }
}
