/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";
import path from "node:path";

import type { AppDetailsOptions, Task } from "electron";

import { ArgumentException } from "@noldova/context.exceptions";
import type { LauncherEntry } from "@noldova/desktop.protocol";

import { Resources } from "../resources.js";

export class TaskbarIdentity {
  public readonly appId: string;
  public readonly iconPath: string;
  public readonly relaunchCommand: string;

  public constructor(appId: string, iconPath: string, relaunchCommand: string) {
    ArgumentException.throwIfNullOrWhitespace(appId, Resources.appIdParameter);
    ArgumentException.throwIfNullOrWhitespace(iconPath, Resources.iconPathParameter);
    ArgumentException.throwIfNullOrWhitespace(relaunchCommand, Resources.relaunchCommandParameter);

    this.appId = appId;
    this.iconPath = iconPath;
    this.relaunchCommand = relaunchCommand;
  }

  public static async createAsync(isPackaged: boolean, executablePath: string, iconFile: string, mainScript: string, argv: readonly string[], workingDirectory: string): Promise<TaskbarIdentity> {
    const kept = argv.flatMap(t => Resources.relaunchArgumentPrefixes
      .filter(prefix => t.startsWith(prefix))
      .map(prefix => `${prefix}${path.resolve(workingDirectory, t.slice(prefix.length))}`));
    const checkout = path.resolve(path.dirname(path.resolve(workingDirectory, mainScript)), ...Resources.repositoryRootSegments);
    const parts = isPackaged ? [executablePath, ...kept] : [executablePath, path.join(checkout, ...Resources.developmentPackageSegments), ...kept];
    return new TaskbarIdentity(
      isPackaged ? Resources.appUserModelId : await TaskbarIdentity.identifyCheckoutAsync(checkout),
      isPackaged ? executablePath : iconFile,
      parts.map(t => Resources.formatQuotedArgument(t)).join(Resources.argumentSeparator));
  }

  public toAppDetails(): AppDetailsOptions {
    return {
      appId: this.appId,
      appIconPath: this.iconPath,
      appIconIndex: 0,
      relaunchCommand: this.relaunchCommand,
      relaunchDisplayName: Resources.applicationName
    };
  }

  public toNewWindowTask(): Task {
    return this.toTask(Resources.newWindowSwitch, Resources.newWindowTaskTitle, Resources.newWindowTaskDescription, this.iconPath);
  }

  public toEntryTask(entry: LauncherEntry): Task {
    const title = entry.title.replace(Resources.trayLabelSpacesPattern, Resources.trayLabelSpace).trim().slice(0, Resources.taskTitleLimit);
    return this.toTask(`${Resources.launcherEntryArgument}${entry.name.text}`, title, title, entry.iconFile ?? this.iconPath);
  }

  private toTask(argument: string, title: string, description: string, iconPath: string): Task {
    const end: number = this.relaunchCommand.startsWith(Resources.argumentQuote) ? this.relaunchCommand.indexOf(Resources.argumentQuote, 1) : -1;
    const program: string = end < 0 ? this.relaunchCommand : this.relaunchCommand.slice(1, end);
    const rest: string = end < 0 ? String.empty : this.relaunchCommand.slice(end + 1).trim();
    return {
      program,
      arguments: [rest, argument].filter(t => t.length > 0).join(Resources.argumentSeparator),
      title,
      description,
      iconPath,
      iconIndex: 0
    };
  }

  private static async identifyCheckoutAsync(checkout: string): Promise<string> {
    const folder = await realpath(checkout).catch(() => checkout);
    const hash = createHash(Resources.checkoutHashAlgorithm).update(folder).digest(Resources.hexEncoding).slice(0, Resources.checkoutHashLength);
    return `${Resources.developmentAppUserModelId}${Resources.idSeparator}${hash}`;
  }
}
