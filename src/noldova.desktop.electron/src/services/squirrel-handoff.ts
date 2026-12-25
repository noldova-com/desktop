/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { accessSync, constants } from "node:fs";
import { dirname } from "node:path";

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";

import { ShipItNotFoundException } from "../exceptions/ship-it-not-found.exception.js";
import { UpdateChangedBeforeHandoffException } from "../exceptions/update-changed-before-handoff.exception.js";
import { UpdateHandoffException } from "../exceptions/update-handoff.exception.js";
import { UpdateNoLongerOfferedException } from "../exceptions/update-no-longer-offered.exception.js";
import { UpdateNotAuthorizedException } from "../exceptions/update-not-authorized.exception.js";
import { UpdateNotStagedInTimeException } from "../exceptions/update-not-staged-in-time.exception.js";
import { UpdateNotStagedException } from "../exceptions/update-not-staged.exception.js";
import type { INativeUpdater } from "../interfaces/i-native-updater.js";
import type { IShipItProcess } from "../interfaces/i-ship-it-process.js";
import type { IUpdateHandoff } from "../interfaces/i-update-handoff.js";
import type { IUpdater } from "../interfaces/i-updater.js";
import type { UpdateReadyRecord } from "../models/update-ready-record.js";
import { UpdateVersion } from "../models/update-version.js";
import { Resources } from "../resources.js";
import { SquirrelFeed } from "./squirrel-feed.js";
import { UpdateController } from "./update-controller.js";

export class SquirrelHandoff implements IUpdateHandoff {
  private readonly updater: IUpdater;
  private readonly native: INativeUpdater;
  private readonly shipIt: IShipItProcess;
  private readonly schedule: (delay: number, run: () => void) => () => void;
  private readonly log: (text: string) => void;
  private readonly bundle: string | null;
  private readonly website: string | null;
  private lateStage: (() => void) | undefined;

  public readonly refusal: string | null = null;

  public constructor(
    updater: IUpdater,
    native: INativeUpdater,
    shipIt: IShipItProcess,
    schedule: (delay: number, run: () => void) => () => void,
    log: (text: string) => void,
    bundle: string | null = null,
    website: string | null = null) {
    this.updater = updater;
    this.native = native;
    this.shipIt = shipIt;
    this.schedule = schedule;
    this.log = log;
    this.bundle = bundle;
    this.website = website;
    this.lateStage = undefined;
  }

  public get needsAdministrator(): boolean {
    return !Object.isNull(this.findUnwritable());
  }

  public async clearAsync(): Promise<void> {
    await this.shipIt.removeStoppedAsync().catch((error: unknown) => this.log(Resources.formatStoppedShipItNotRemoved(String(error))));
  }

  public async handOffAsync(record: UpdateReadyRecord): Promise<number> {
    if (this.updater.downloadedFile !== record.file) {
      const offered = await this.updater.checkAsync();
      if (offered !== record.version && (Object.isNull(offered) || !UpdateVersion.isNewer(offered, record.version)))
        throw new UpdateNoLongerOfferedException(record.version);
    }
    if (await UpdateController.hashFileAsync(record.file).catch(() => null) !== record.sha512)
      throw new UpdateChangedBeforeHandoffException();
    const feed = await SquirrelFeed.openAsync(record.file, this.log);
    try {
      this.native.setFeedURL({ url: feed.url, headers: feed.headers });
      await this.stageAsync();
      const processId = await this.shipIt.findAsync();
      if (Object.isNull(processId))
        throw new ShipItNotFoundException();
      return processId;
    }
    catch (error) {
      await this.removeShipItAsync();
      throw error;
    }
    finally {
      feed.close();
    }
  }

  private stageAsync(): Promise<void> {
    const unwritable = this.findUnwritable();
    if (!Object.isNull(unwritable))
      this.log(Resources.formatUpdateNeedsAdministrator(unwritable));
    return new Promise((resolve, reject) => {
      const finish = (failure: UpdateHandoffException | null): void => {
        cancel();
        this.native.removeListener(Resources.squirrelStagedEvent, onStaged);
        this.native.removeListener(Resources.errorEvent, onFailed);
        if (Object.isNull(failure))
          resolve();
        else
          reject(failure);
      };
      const onStaged = (): void => finish(null);
      const onFailed = (error: unknown): void => finish(SquirrelHandoff.isRefused(error)
        ? new UpdateNotAuthorizedException(this.website, new ExceptionOptions(error))
        : new UpdateNotStagedException(new ExceptionOptions(error)));
      const cancel = Object.isNull(unwritable) ? this.schedule(Resources.updateStageLimit, () => {
        finish(new UpdateNotStagedInTimeException());
        this.lateStage = () => {
          this.forgetLateStage();
          void this.removeShipItAsync();
        };
        this.native.on(Resources.squirrelStagedEvent, this.lateStage);
      }) : () => undefined;
      this.native.on(Resources.squirrelStagedEvent, onStaged);
      this.native.on(Resources.errorEvent, onFailed);
      this.forgetLateStage();
      try {
        this.native.checkForUpdates();
      }
      catch (error) {
        onFailed(error);
      }
    });
  }

  private static isRefused(error: unknown): boolean {
    return error instanceof Error && Resources.errorDomainField in error && Resources.errorCodeField in error
      && error[Resources.errorDomainField] === Resources.osStatusErrorDomain && Resources.authorizationRefusals.includes(Number(error[Resources.errorCodeField]));
  }

  private findUnwritable(): string | null {
    if (Object.isNull(this.bundle))
      return null;
    try {
      accessSync(this.bundle, constants.W_OK);
      accessSync(dirname(this.bundle), constants.W_OK);
      return null;
    }
    catch {
      return this.bundle;
    }
  }

  private forgetLateStage(): void {
    if (!Object.isUndefined(this.lateStage))
      this.native.removeListener(Resources.squirrelStagedEvent, this.lateStage);
    this.lateStage = undefined;
  }

  private async removeShipItAsync(): Promise<void> {
    await this.shipIt.removeAsync().catch((error: unknown) => this.log(Resources.formatStagedUpdateKept(String(error))));
  }
}
