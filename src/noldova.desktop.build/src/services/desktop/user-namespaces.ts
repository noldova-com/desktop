/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BuildException } from "../../exceptions/build.exception.ts";
import { Resources } from "../../resources.ts";
import type { ProcessRunner } from "../processes/process-runner.ts";

export class UserNamespaces {
  public static async findRefusalAsync(readTextAsync: (file: string) => Promise<string | null>): Promise<string | null> {
    for (const [file, value] of Resources.userNamespaceRestrictions)
      if ((await readTextAsync(file))?.trim() === value)
        return Resources.formatUserNamespaceRefusal(file, value);
    return null;
  }

  public static createProgramProbe(runner: ProcessRunner, folder: string, environment: NodeJS.ProcessEnv): (program: string) => Promise<boolean> {
    return program => UserNamespaces.canProgramEnterAsync(program, environment,
      async (command, commandArguments, launched) => (await runner.captureAsync(command, commandArguments, folder, Resources.namespaceProbeLimit, launched)).exitCode);
  }

  public static canProgramEnterAsync(program: string, environment: NodeJS.ProcessEnv,
    runAsync: (command: string, commandArguments: readonly string[], environment: NodeJS.ProcessEnv) => Promise<number | null>): Promise<boolean> {
    const launched = { ...environment, [Resources.runAsNodeVariable]: Resources.runAsNodeValue };
    return UserNamespaces.canEnterAsync((command, commandArguments) => runAsync(program, [...Resources.programProbeArguments, command, ...commandArguments], launched));
  }

  public static async canEnterAsync(runAsync: (command: string, commandArguments: readonly string[]) => Promise<number | null>): Promise<boolean> {
    try {
      return await runAsync(Resources.userNamespacesProbeCommand, Resources.userNamespacesProbeArguments) === 0;
    }
    catch (error) {
      if (error instanceof BuildException)
        return false;
      throw error;
    }
  }
}
