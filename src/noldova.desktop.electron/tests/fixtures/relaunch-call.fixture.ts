/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class RelaunchCall {
  public readonly command: readonly string[];
  public readonly environment: NodeJS.ProcessEnv;
  public readonly workingDirectory: string;

  public constructor(command: readonly string[], environment: NodeJS.ProcessEnv, workingDirectory: string) {
    this.command = command;
    this.environment = environment;
    this.workingDirectory = workingDirectory;
  }
}
