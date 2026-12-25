/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";
import { join } from "node:path";

import "@noldova/context.core";

import { ProfileHolder } from "../enums/profile-holder.js";
import type { IApplicationHost } from "../interfaces/i-application-host.js";
import type { IDialogHost } from "../interfaces/i-dialog-host.js";
import type { IMainProcessEnvironment } from "../interfaces/i-main-process-environment.js";
import type { IProfileFolderHost } from "../interfaces/i-profile-folder-host.js";
import { ErrorCode } from "../models/error-code.js";
import { Resources } from "../resources.js";
import type { MainProcessLog } from "./main-process-log.js";

export class RefusedStart {
  private readonly app: Pick<IApplicationHost, "exit" | "getPath" | "setPath" | "whenReady">;
  private readonly dialog: Pick<IDialogHost, "showMessageBox">;
  private readonly log: Pick<MainProcessLog, "writeShared">;
  private readonly platform: string;
  private readonly processId: number;
  private readonly profile: string;
  private readonly profiles: IProfileFolderHost;
  private readonly standIn: string;

  public constructor(
    app: Pick<IApplicationHost, "exit" | "getPath" | "setPath" | "whenReady">,
    dialog: Pick<IDialogHost, "showMessageBox">,
    process: Pick<IMainProcessEnvironment, "platform" | "processId" | "profiles" | "temporaryFolder">,
    log: Pick<MainProcessLog, "writeShared">,
    profile: string) {
    this.app = app;
    this.dialog = dialog;
    this.log = log;
    this.platform = process.platform;
    this.processId = process.processId;
    this.profile = profile;
    this.profiles = process.profiles;
    this.standIn = join(process.temporaryFolder, Resources.formatStandInProfileName(process.processId, randomUUID()));
  }

  public async endAsync(): Promise<void> {
    this.app.setPath(Resources.userDataPath, this.standIn);
    const holder = await this.profiles.findHolderAsync(this.profile);
    if (holder === ProfileHolder.OtherInstance) {
      this.log.writeShared(Resources.formatSingleInstanceLockRefused(this.processId));
      await this.profiles.removeAsync(this.standIn);
      this.app.exit(Resources.quitExitCode);
      return;
    }
    const detail = await this.explainAsync(holder);
    this.log.writeShared(Resources.formatStartWithoutLockRefused(detail));
    void this.showAsync(detail);
  }

  private async showAsync(detail: string): Promise<void> {
    await this.app.whenReady();
    await this.dialog.showMessageBox(null, { type: Resources.errorBoxType, message: Resources.startRefused, detail, buttons: [Resources.quitButton], noLink: true });
    await this.profiles.removeAsync(this.standIn);
    this.app.exit(Resources.failureExitCode);
  }

  private async explainAsync(holder: ProfileHolder): Promise<string> {
    try {
      await this.profiles.createAsync(this.profile);
      await this.profiles.tryWritingAsync(this.profile);
    }
    catch (error) {
      return this.explainFailureAsync(this.profile, error);
    }
    const temporary = this.app.getPath(Resources.temporaryPath);
    try {
      if (this.platform !== Resources.windowsPlatform)
        await this.profiles.tryWritingAsync(temporary);
    }
    catch (error) {
      return this.explainFailureAsync(temporary, error);
    }
    return holder === ProfileHolder.Unknown ? Resources.formatProfileHolderUnknown(this.profile) : Resources.formatProfileLockRefused(this.profile);
  }

  private async explainFailureAsync(folder: string, error: unknown): Promise<string> {
    if (ErrorCode.isOneOf(error, [Resources.fullQuotaErrorCode]))
      return Resources.formatStartOnFullQuota(folder);
    if (ErrorCode.isOneOf(error, Resources.fullDiskErrorCodes)) {
      const free = await this.profiles.readFreeBytesAsync(folder);
      return Resources.formatStartOnFullDisk(folder, free + Resources.startSpaceBytes, free);
    }
    if (ErrorCode.isOneOf(error, [Resources.readOnlyErrorCode]))
      return Resources.formatStartOnReadOnlyDrive(folder);
    if (ErrorCode.isOneOf(error, [Resources.missingErrorCode]))
      return Resources.formatStartWithoutFolder(folder);
    return ErrorCode.isOneOf(error, Resources.deniedErrorCodes)
      ? Resources.formatStartWithoutPermission(folder)
      : Resources.formatStartWithoutWriting(folder, String(error));
  }
}
