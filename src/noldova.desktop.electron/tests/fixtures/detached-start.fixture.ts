/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class DetachedStart {
  public readonly command: readonly string[];
  public readonly environment: NodeJS.ProcessEnv;

  public constructor(command: readonly string[], environment: NodeJS.ProcessEnv) {
    this.command = command;
    this.environment = environment;
  }
}
