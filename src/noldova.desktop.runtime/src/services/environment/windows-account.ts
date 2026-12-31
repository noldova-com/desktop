/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";

import "@noldova/context.core";

import { UserIdentityUnreadableException } from "../../exceptions/user-identity-unreadable.exception.js";
import { Resources } from "../../resources.js";
import type { SystemCommand } from "../commands/system-command.js";
import { WindowsVariable } from "./windows-variable.js";

export class WindowsAccount {
  private readonly command: SystemCommand;
  private readonly environment: NodeJS.ProcessEnv;

  public constructor(command: SystemCommand, environment: NodeJS.ProcessEnv) {
    this.command = command;
    this.environment = environment;
  }

  public async readIdentifierAsync(): Promise<string> {
    const identity = await this.command.runAsync(path.win32.join(WindowsVariable.readToolsFolder(this.environment), Resources.identityCommandName), Resources.identityArguments);
    const identifier = Resources.securityIdentifierPattern.exec(identity)?.[1];
    if (Object.isUndefined(identifier))
      throw new UserIdentityUnreadableException(identity);
    return identifier;
  }
}
