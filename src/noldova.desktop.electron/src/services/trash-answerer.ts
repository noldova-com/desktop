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

import type { IDiskFiles } from "../interfaces/i-disk-files.js";
import type { IShellHost } from "../interfaces/i-shell-host.js";
import { CaughtFailure } from "../models/caught-failure.js";
import { ErrorCode } from "../models/error-code.js";
import { Resources } from "../resources.js";
import type { RecycleBin } from "./recycle-bin.js";
import type { RuntimeCaller } from "./runtime-caller.js";
import { ShownFilePolicy } from "./shown-file-policy.js";

export class TrashAnswerer {
  private readonly shell: IShellHost;
  private readonly platform: string;
  private readonly files: IDiskFiles;
  private readonly bin: RecycleBin;
  private readonly runtime: RuntimeCaller;
  private readonly log: (text: string) => void;

  public constructor(shell: IShellHost, platform: string, files: IDiskFiles, bin: RecycleBin, runtime: RuntimeCaller,
    log: (text: string) => void) {
    this.shell = shell;
    this.platform = platform;
    this.files = files;
    this.bin = bin;
    this.runtime = runtime;
    this.log = log;
  }

  public async answerAsync(payload: JsonValue): Promise<void> {
    const asker = this.runtime.pinned();
    let command: TrashCommand;
    try {
      command = TrashCommand.fromJson(payload);
    }
    catch (error) {
      this.log(Resources.formatTrashCommandInvalid(CaughtFailure.expect(error, JsonException).message));
      return;
    }
    const failure = await this.moveAsync(command);
    await asker.callAsync(ShellMethods.trashAnswered, new TrashAnswered(command.call, failure).toJson());
  }

  private async moveAsync(command: TrashCommand): Promise<TrashFailureKind | null> {
    const { folder, name } = command;
    if (!TrashCommand.isItemName(name, this.platform) || !Object.isNull(ShownFilePolicy.findPathRefusal(folder, this.platform, Resources.shownFileNotAbsolute)))
      return TrashFailureKind.Unsafe;
    const isWindows = this.platform === Resources.windowsPlatform;
    const item = (isWindows ? win32 : posix).join(folder, name);
    try {
      const room = isWindows ? await this.bin.readRoomAsync(item) : null;
      if (await this.files.realpath(folder) !== folder || !(await this.files.lstat(folder)).isDirectory())
        return TrashFailureKind.Unsafe;
      const status = await this.files.lstat(item);
      if (isWindows && room?.takes(status) !== true)
        return this.refuse(Resources.trashNotKept);
    }
    catch (error) {
      if (ErrorCode.isOneOf(error, Resources.missingFolderCodes))
        return TrashFailureKind.Missing;
      return this.refuse(TrashAnswerer.reasonOf(error));
    }
    try {
      await this.shell.trashItem(item);
      return null;
    }
    catch (error) {
      return this.refuse(TrashAnswerer.reasonOf(error));
    }
  }

  private refuse(reason: string): TrashFailureKind {
    this.log(Resources.formatTrashRefused(reason));
    return TrashFailureKind.Refused;
  }

  private static reasonOf(error: unknown): string {
    return ErrorCode.of(error) ?? Resources.trashFailureWithoutCode;
  }
}
