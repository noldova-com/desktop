/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { posix, win32 } from "node:path";

import "@noldova/context.core";
import { JsonException, type JsonValue } from "@noldova/context.json";
import { ShellMethods, TrashAnswered, TrashCommand, TrashFailureKind } from "@noldova/desktop.protocol";

import type { IShellHost } from "../interfaces/i-shell-host.js";
import type { IShownPathFiles } from "../interfaces/i-shown-path-files.js";
import { CaughtFailure } from "../models/caught-failure.js";
import { ErrorCode } from "../models/error-code.js";
import { Resources } from "../resources.js";
import type { RuntimeCaller } from "./runtime-caller.js";
import { ShownFilePolicy } from "./shown-file-policy.js";

export class TrashAnswerer {
  private readonly shell: IShellHost;
  private readonly platform: string;
  private readonly files: IShownPathFiles;
  private readonly runtime: RuntimeCaller;
  private readonly log: (text: string) => void;

  public constructor(shell: IShellHost, platform: string, files: IShownPathFiles, runtime: RuntimeCaller, log: (text: string) => void) {
    this.shell = shell;
    this.platform = platform;
    this.files = files;
    this.runtime = runtime;
    this.log = log;
  }

  public async answerAsync(payload: JsonValue): Promise<void> {
    let command: TrashCommand;
    try {
      command = TrashCommand.fromJson(payload);
    }
    catch (error) {
      this.log(Resources.formatTrashCommandInvalid(CaughtFailure.expect(error, JsonException).message));
      return;
    }
    const failure = await this.moveAsync(command);
    await this.runtime.callAsync(ShellMethods.trashAnswered, new TrashAnswered(command.call, failure).toJson());
  }

  private async moveAsync(command: TrashCommand): Promise<TrashFailureKind | null> {
    const { folder, name } = command;
    if (!TrashCommand.isItemName(name, this.platform) || !Object.isNull(ShownFilePolicy.findPathRefusal(folder, this.platform, Resources.shownFileNotAbsolute)))
      return TrashFailureKind.Unsafe;
    const item = (this.platform === Resources.windowsPlatform ? win32 : posix).join(folder, name);
    try {
      if (await this.files.realpath(folder) !== folder || !(await this.files.lstat(folder)).isDirectory())
        return TrashFailureKind.Unsafe;
      await this.files.lstat(item);
    }
    catch (error) {
      if (ErrorCode.isOneOf(error, Resources.missingFolderCodes))
        return TrashFailureKind.Missing;
      return this.refuse(error);
    }
    try {
      await this.shell.trashItem(item);
      return null;
    }
    catch (error) {
      return this.refuse(error);
    }
  }

  private refuse(error: unknown): TrashFailureKind {
    this.log(Resources.formatTrashRefused(ErrorCode.of(error) ?? String(error)));
    return TrashFailureKind.Refused;
  }
}
