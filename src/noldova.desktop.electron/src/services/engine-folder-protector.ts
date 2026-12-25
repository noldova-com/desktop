/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { FolderProtectorFactory, type IFolderProtector, SystemCommand } from "@noldova/desktop.runtime";

import { Resources } from "../resources.js";

export class EngineFolderProtector implements IFolderProtector {
  private readonly platform: string;
  private readonly command: Pick<SystemCommand, "runAsync">;
  private readonly protector: IFolderProtector;

  public constructor(platform: string, command: Pick<SystemCommand, "runAsync">, protector: IFolderProtector) {
    this.platform = platform;
    this.command = command;
    this.protector = protector;
  }

  public static create(platform: string, environment: NodeJS.ProcessEnv): EngineFolderProtector {
    const command = new SystemCommand();
    return new EngineFolderProtector(platform, command, FolderProtectorFactory.create(platform, command, environment));
  }

  public async protectAsync(folder: string): Promise<void> {
    if (this.platform === Resources.macPlatform)
      await this.command.runAsync(Resources.changeModeProgram, [Resources.removeAccessListArgument, folder]);
    await this.protector.protectAsync(folder);
  }
}
