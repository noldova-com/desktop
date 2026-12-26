/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class CommandLineResources {
  public static readonly commandLineArgument: string = "--command-line";
  public static readonly webLinkArgument: string = "--open-web-link";
  public static readonly endOfOptions: string = "--";
  public static readonly failureExitCode: number = 1;

  public static formatCommandLineNotLoaded(reason: string): string {
    return `The command line could not load: ${reason}\n`;
  }
}
