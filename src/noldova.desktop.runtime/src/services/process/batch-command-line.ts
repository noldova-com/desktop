/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";

import "@noldova/context.core";

import { BatchArgumentRefusedException } from "../../exceptions/batch-argument-refused.exception.js";
import { BatchSystemRootMissingException } from "../../exceptions/batch-system-root-missing.exception.js";
import { ProcessLaunch } from "../../models/process-launch.js";
import { Resources } from "../../resources.js";
import { WindowsVariable } from "../environment/windows-variable.js";

export class BatchCommandLine {
  public static create(environment: NodeJS.ProcessEnv, file: string, launchArguments: readonly string[]): ProcessLaunch {
    const systemRoot = WindowsVariable.read(environment, Resources.systemRootVariable);
    if (Object.isUndefined(systemRoot) || String.isNullOrWhitespace(systemRoot))
      throw new BatchSystemRootMissingException();
    if (launchArguments.some(t => Resources.batchRefusedArgumentPattern.test(t)))
      throw new BatchArgumentRefusedException(file);

    const line = [BatchCommandLine.escapeMetacharacters(file), ...launchArguments.map(t => BatchCommandLine.escapeArgument(t))].join(Resources.commandLineSeparator);
    return new ProcessLaunch(
      path.win32.join(systemRoot, Resources.systemFolderName, Resources.commandShellName),
      [...Resources.commandShellArguments, `${Resources.argumentQuote}${line}${Resources.argumentQuote}`],
      true);
  }

  private static escapeArgument(value: string): string {
    const quoted = value.replace(Resources.trailingBackslashesPattern, Resources.trailingBackslashesReplacement);
    return BatchCommandLine.escapeMetacharacters(BatchCommandLine.escapeMetacharacters(`${Resources.argumentQuote}${quoted}${Resources.argumentQuote}`));
  }

  private static escapeMetacharacters(value: string): string {
    return value.replace(Resources.batchMetacharacterPattern, Resources.batchMetacharacterEscape);
  }
}
