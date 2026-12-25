/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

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
  private readonly app: Pick<IApplicationHost, "exit" | "quit" | "setPath" | "whenReady">;
  private readonly dialog: Pick<IDialogHost, "showMessageBox">;
  private readonly log: Pick<MainProcessLog, "writeShared">;
  private readonly processId: number;
  private readonly profile: string;
  private readonly profiles: IProfileFolderHost;
  private readonly standIn: string;

  public constructor(
    app: Pick<IApplicationHost, "exit" | "quit" | "setPath" | "whenReady">,
    dialog: Pick<IDialogHost, "showMessageBox">,
    process: Pick<IMainProcessEnvironment, "processId" | "profiles" | "temporaryFolder">,
    log: Pick<MainProcessLog, "writeShared">,
    profile: string) {
    this.app = app;
    this.dialog = dialog;
    this.log = log;
    this.processId = process.processId;
    this.profile = profile;
    this.profiles = process.profiles;
    this.standIn = join(process.temporaryFolder, Resources.formatStandInProfileName(process.processId));
  }

  public async endAsync(): Promise<void> {
    this.app.setPath(Resources.userDataPath, this.standIn);
    if (await this.profiles.findHolderAsync(this.profile) === ProfileHolder.OtherInstance) {
      this.log.writeShared(Resources.formatSingleInstanceLockRefused(this.processId));
      await this.profiles.removeAsync(this.standIn);
      this.app.quit();
      return;
    }
    const detail = await this.explainAsync();
    this.log.writeShared(Resources.formatStartWithoutLockRefused(detail));
    void this.showAsync(detail);
  }

  private async showAsync(detail: string): Promise<void> {
    await this.app.whenReady();
    await this.dialog.showMessageBox(null, { type: Resources.errorBoxType, message: Resources.startRefused, detail, buttons: [Resources.quitButton], noLink: true });
    await this.profiles.removeAsync(this.standIn);
    this.app.exit(Resources.failureExitCode);
  }

  private async explainAsync(): Promise<string> {
    try {
      await this.profiles.tryWritingAsync(this.profile);
      return Resources.formatProfileHolderUnknown(this.profile);
    }
    catch (error) {
      if (ErrorCode.isOneOf(error, Resources.fullDiskErrorCodes)) {
        const free = await this.profiles.readFreeBytesAsync(this.profile);
        return Resources.formatStartOnFullDisk(this.profile, free + Resources.startSpaceBytes, free);
      }
      if (ErrorCode.isOneOf(error, [Resources.readOnlyErrorCode]))
        return Resources.formatStartOnReadOnlyDrive(this.profile);
      return ErrorCode.isOneOf(error, Resources.deniedErrorCodes)
        ? Resources.formatStartWithoutPermission(this.profile)
        : Resources.formatStartWithoutWriting(this.profile, String(error));
    }
  }
}
