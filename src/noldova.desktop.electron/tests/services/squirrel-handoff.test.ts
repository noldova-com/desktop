/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createHash } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import {
  type IShipItProcess, ShipItNotFoundException, SquirrelHandoff, StaleUpdateException, UpdateChangedBeforeHandoffException, UpdateFeedUnreachableException,
  UpdateNoLongerOfferedException, UpdateNotAuthorizedException, UpdateNotStagedException, UpdateNotStagedInTimeException, UpdateReadyRecord
} from "@noldova/desktop.electron";
import { FolderCreation } from "@noldova/desktop.runtime";

import { Condition } from "../fixtures/condition.fixture.js";
import { UnwritableFolderFixture } from "../fixtures/unwritable-folder.fixture.js";
import { FakeNativeUpdater } from "../fixtures/fake-native-updater.fixture.js";
import { FakeUpdater } from "../fixtures/fake-updater.fixture.js";

class FakeShipItProcess implements IShipItProcess {
  public processId: number | null = 5230;
  public removals: number = 0;
  public stoppedRemovals: number = 0;
  public find: () => Promise<number | null> = () => Promise.resolve(this.processId);
  public remove: () => Promise<void> = () => Promise.resolve();
  public removeStopped: () => Promise<void> = () => Promise.resolve();

  public findAsync(): Promise<number | null> {
    return this.find();
  }

  public removeAsync(): Promise<void> {
    this.removals++;
    return this.remove();
  }

  public removeStoppedAsync(): Promise<void> {
    this.stoppedRemovals++;
    return this.removeStopped();
  }
}

class ScheduledTimer {
  public readonly delay: number;
  public readonly run: () => void;
  public isCancelled: boolean = false;

  public constructor(delay: number, run: () => void) {
    this.delay = delay;
    this.run = run;
  }
}

class SquirrelHandoffFixture {
  public static readonly CONTENT: string = "Noldova Desktop Sample 1.3.0 for macOS";

  public readonly updater: FakeUpdater;
  public readonly native: FakeNativeUpdater = new FakeNativeUpdater();
  public readonly timers: ScheduledTimer[] = [];
  public readonly shipIt: FakeShipItProcess = new FakeShipItProcess();
  public readonly lines: string[] = [];
  public readonly handoff: SquirrelHandoff;

  private constructor(folder: string, bundle: string | null, website: string | null) {
    this.updater = new FakeUpdater(join(folder, "pending", "Noldova Desktop Sample-macos-arm64.zip"));
    this.handoff = new SquirrelHandoff(this.updater, this.native, this.shipIt, (delay, run) => {
      const timer = new ScheduledTimer(delay, run);
      this.timers.push(timer);
      return () => timer.isCancelled = true;
    }, t => this.lines.push(t), bundle, website);
  }

  public static async runAsync(run: (fixture: SquirrelHandoffFixture, folder: string) => Promise<void>, bundle: string | null = null, website: string | null = null): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-squirrel-handoff-");
    try {
      const fixture = new SquirrelHandoffFixture(folder, Object.isNull(bundle) ? null : join(folder, bundle), website);
      await mkdir(dirname(fixture.updater.packagePath), { recursive: true });
      await writeFile(fixture.updater.packagePath, SquirrelHandoffFixture.CONTENT);
      await run(fixture, folder);
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  public record(sha512: string = createHash("sha512").update(SquirrelHandoffFixture.CONTENT).digest("base64")): UpdateReadyRecord {
    return new UpdateReadyRecord("1.3.0", this.updater.packagePath, sha512, true, null);
  }
}

@TestClass
export class SquirrelHandoffTests {
  @TestMethod
  public removesTheJobAFinishedInstallLeftAndLogsOneItCannotRemove(): Promise<void> {
    return SquirrelHandoffFixture.runAsync(async fixture => {
      await fixture.handoff.clearAsync();
      fixture.shipIt.removeStopped = () => Promise.reject(new ShipItNotFoundException());
      await fixture.handoff.clearAsync();

      Assert.areEqual(2, fixture.shipIt.stoppedRemovals);
      Assert.areEqual(0, fixture.shipIt.removals);
      Assert.areEqual(JSON.stringify(["The job of an installed update could not be removed, so it is tried again at the next start: ShipItNotFoundException: macOS prepared the update, but nothing is waiting to install it."]),
        JSON.stringify(fixture.lines));
    });
  }

  @TestMethod
  public stagesAnUpdateDownloadedInThisProcessAndGivesItsShipItProcess(): Promise<void> {
    return SquirrelHandoffFixture.runAsync(async fixture => {
      fixture.updater.downloadedFile = fixture.updater.packagePath;

      const processId = await fixture.handoff.handOffAsync(fixture.record());

      Assert.areEqual(5230, processId);
      Assert.isNull(fixture.handoff.refusal);
      Assert.areEqual(0, fixture.updater.checks);
      Assert.areEqual(1, fixture.native.checks);
      Assert.areEqual(0, fixture.native.count);
      Assert.areEqual(0, fixture.shipIt.removals);
      Assert.areEqual(JSON.stringify([[120_000, true]]), JSON.stringify(fixture.timers.map(t => [t.delay, t.isCancelled])));
    });
  }

  @TestMethod
  public async stagesAnUpdateRestoredFromItsRecordWithoutDownloadingItAgainAlsoWhenTheFeedOffersANewerOne(): Promise<void> {
    for (const offered of ["1.3.0", "1.4.0"])
      await SquirrelHandoffFixture.runAsync(async fixture => {
        fixture.updater.check = () => Promise.resolve(offered);
        const given = Promise.withResolvers<string>();
        fixture.native.onCheck = t => {
          const feed = t.feed;
          Assert.isNotNull(feed);
          given.resolve(fetch(feed.url, { headers: feed.headers }).then(async u => (await fetch((await u.json() as { url: string }).url)).text()).finally(() => t.emit("update-downloaded")));
        };

        const processId = await fixture.handoff.handOffAsync(fixture.record());

        Assert.areEqual(5230, processId);
        Assert.areEqual(SquirrelHandoffFixture.CONTENT, await given.promise);
        Assert.areEqual(1, fixture.updater.checks);
        Assert.areEqual(0, fixture.updater.downloads);
        Assert.areEqual(1, fixture.native.checks);
        await Assert.throwsAsync(() => fetch(String(fixture.native.feed?.url)), Error);
      });
  }

  @TestMethod
  public refusesAVersionTheFeedNoLongerOffersOrAZipThatChanged(): Promise<void> {
    return SquirrelHandoffFixture.runAsync(async fixture => {
      fixture.updater.check = () => Promise.resolve("1.2.9");
      await Assert.throwsAsync(() => fixture.handoff.handOffAsync(fixture.record()), UpdateNoLongerOfferedException);
      fixture.updater.check = () => Promise.resolve(null);
      const gone = await Assert.throwsAsync(() => fixture.handoff.handOffAsync(fixture.record()), UpdateNoLongerOfferedException);
      fixture.updater.check = () => Promise.reject(new UpdateFeedUnreachableException());
      const unreachable = await Assert.throwsAsync(() => fixture.handoff.handOffAsync(fixture.record()), UpdateFeedUnreachableException);
      fixture.updater.downloadedFile = fixture.updater.packagePath;
      const changed = await Assert.throwsAsync(() => fixture.handoff.handOffAsync(fixture.record("b3RoZXI=")), UpdateChangedBeforeHandoffException);
      await rm(fixture.updater.packagePath);
      const missing = await Assert.throwsAsync(() => fixture.handoff.handOffAsync(fixture.record()), UpdateChangedBeforeHandoffException);

      Assert.areEqual("The update feed no longer offers version 1.3.0.", gone.message);
      Assert.isInstanceOf(gone, StaleUpdateException);
      Assert.areEqual("Noldova Desktop Sample couldn't reach its update feed.", unreachable.message);
      Assert.areEqual("The downloaded update has changed since it was checked, so it wasn't installed.", changed.message);
      Assert.isInstanceOf(changed, StaleUpdateException);
      Assert.areEqual(changed.message, missing.message);
      Assert.isInstanceOf(missing, StaleUpdateException);
      Assert.areEqual(0, fixture.updater.downloads);
      Assert.areEqual(0, fixture.native.checks);
      Assert.areEqual(0, fixture.shipIt.removals);
    });
  }

  @TestMethod
  public removesTheShipItJobWhenSquirrelFailsToStageTheUpdateOrHasNotWithinTwoMinutes(): Promise<void> {
    return SquirrelHandoffFixture.runAsync(async fixture => {
      fixture.updater.downloadedFile = fixture.updater.packagePath;
      const reported = new Error("Code signature at URL did not pass validation");
      fixture.native.onCheck = t => t.emit("error", reported);
      const failed = await Assert.throwsAsync(() => fixture.handoff.handOffAsync(fixture.record()), UpdateNotStagedException);
      const thrown = new Error("Update check failed. The feed URL is not set.");
      fixture.native.onCheck = () => {
        throw thrown;
      };
      const refused = await Assert.throwsAsync(() => fixture.handoff.handOffAsync(fixture.record()), UpdateNotStagedException);
      fixture.native.onCheck = () => undefined;
      const waiting = Assert.throwsAsync(() => fixture.handoff.handOffAsync(fixture.record()), UpdateNotStagedInTimeException);
      await Condition.waitAsync(() => fixture.timers.length === 3);
      fixture.timers[2]?.run();
      const late = await waiting;
      const removedBeforeStage = fixture.shipIt.removals;
      fixture.native.emit("update-downloaded");
      fixture.native.emit("update-downloaded");

      Assert.areEqual("macOS couldn't prepare the update for installing.", failed.message);
      Assert.areEqual(reported, failed.cause);
      Assert.areEqual(thrown, refused.cause);
      Assert.areEqual("macOS didn't prepare the update for installing within 2 minutes.", late.message);
      Assert.areEqual(3, removedBeforeStage);
      Assert.areEqual(4, fixture.shipIt.removals);
      Assert.areEqual(0, fixture.native.count);
      Assert.areEqual(JSON.stringify([true, true, true]), JSON.stringify(fixture.timers.map(t => t.isCancelled)));
    });
  }

  @TestMethod
  public waitsForMacOSsAdministratorsPasswordWithNoTimeLimitWhenThisAccountCannotWriteTheApp(): Promise<void> {
    return SquirrelHandoffFixture.runAsync(async (fixture, folder) => {
      const bundle = join(folder, "Applications", "Noldova Desktop Sample.app");
      await mkdir(bundle, { recursive: true });
      fixture.updater.downloadedFile = fixture.updater.packagePath;
      fixture.native.onCheck = () => undefined;
      const results: string[] = [];
      for (const unwritable of [null, bundle, dirname(bundle)]) {
        using _folder = Object.isNull(unwritable) ? null : new UnwritableFolderFixture(unwritable);
        const needsAdministrator = fixture.handoff.needsAdministrator;
        const checks = fixture.native.checks;
        const timers = fixture.timers.length;
        if (Object.isNull(unwritable)) {
          const waiting = Assert.throwsAsync(() => fixture.handoff.handOffAsync(fixture.record()), UpdateNotStagedInTimeException);
          await Condition.waitAsync(() => fixture.timers.length === timers + 1);
          fixture.timers[timers]?.run();
          results.push(`${String(needsAdministrator)} ${(await waiting).message}`);
          continue;
        }
        const staging = fixture.handoff.handOffAsync(fixture.record());
        await Condition.waitAsync(() => fixture.native.checks === checks + 1);
        Assert.areEqual(timers, fixture.timers.length);
        fixture.native.emit("update-downloaded");
        results.push(`${String(needsAdministrator)} ${String(await staging)}`);
      }

      Assert.areEqual(JSON.stringify(["false macOS didn't prepare the update for installing within 2 minutes.", "true 5230", "true 5230"]), JSON.stringify(results));
      Assert.areEqual(JSON.stringify([1, 2].map(() => `This account can't write ${bundle} or its folder, so macOS may ask for an administrator's password to install the update.`)),
        JSON.stringify(fixture.lines));
    }, join("Applications", "Noldova Desktop Sample.app"));
  }

  @TestMethod
  public namesTheProductsWebsiteWhenMacOSsPasswordPromptIsCancelledSoThePersonCanStopBeingAsked(): Promise<void> {
    return SquirrelHandoffFixture.runAsync(async fixture => {
      fixture.updater.downloadedFile = fixture.updater.packagePath;
      fixture.native.onCheck = t => t.emit("error", Object.assign(new Error("The operation couldn't be completed. (OSStatus error -60006.)"),
        { domain: "NSOSStatusErrorDomain", code: -60006 }));

      const failure = await Assert.throwsAsync(() => fixture.handoff.handOffAsync(fixture.record()), UpdateNotAuthorizedException);

      Assert.areEqual("The update wasn't installed, because macOS didn't get an administrator's password. Choose Restart to update to try again. "
        + "To stop being asked, install the newest .pkg from https://noldova.example/desktop-sample.", failure.message);
    }, null, "https://noldova.example/desktop-sample");
  }

  @TestMethod
  public needsNoAdministratorWithoutABundle(): Promise<void> {
    return SquirrelHandoffFixture.runAsync(fixture => {
      Assert.isFalse(fixture.handoff.needsAdministrator);
      return Promise.resolve();
    });
  }

  @TestMethod
  @TestData("NSOSStatusErrorDomain", -60006, true)
  @TestData("NSOSStatusErrorDomain", -60005, true)
  @TestData("NSOSStatusErrorDomain", -60007, false)
  @TestData("SQRLUpdaterErrorDomain", -60006, false)
  @TestData(null, null, false)
  public saysTheUpdateWasRefusedOnlyWhenMacOSsPasswordPromptIsCancelledOrDenied(domain: string | null, code: number | null, isRefused: boolean): Promise<void> {
    return SquirrelHandoffFixture.runAsync(async fixture => {
      fixture.updater.downloadedFile = fixture.updater.packagePath;
      const reported = new Error("The operation couldn't be completed. (OSStatus error -60006.)");
      if (!Object.isNull(domain))
        Object.assign(reported, { domain, code });
      fixture.native.onCheck = t => t.emit("error", reported);

      const failure = isRefused
        ? await Assert.throwsAsync(() => fixture.handoff.handOffAsync(fixture.record()), UpdateNotAuthorizedException)
        : await Assert.throwsAsync(() => fixture.handoff.handOffAsync(fixture.record()), UpdateNotStagedException);

      Assert.areEqual(isRefused ? "The update wasn't installed, because macOS didn't get an administrator's password. Choose Restart to update to try again." : "macOS couldn't prepare the update for installing.", failure.message);
      Assert.areEqual(reported, failure.cause);
      Assert.areEqual(1, fixture.shipIt.removals);
    });
  }

  @TestMethod
  public forgetsALateStageOnceTheNextHandoffStages(): Promise<void> {
    return SquirrelHandoffFixture.runAsync(async fixture => {
      fixture.updater.downloadedFile = fixture.updater.packagePath;
      fixture.native.onCheck = () => undefined;
      const waiting = Assert.throwsAsync(() => fixture.handoff.handOffAsync(fixture.record()), UpdateNotStagedInTimeException);
      await Condition.waitAsync(() => fixture.timers.length === 1);
      fixture.timers[0]?.run();
      await waiting;
      fixture.native.onCheck = t => t.emit("update-downloaded");

      const processId = await fixture.handoff.handOffAsync(fixture.record());

      Assert.areEqual(5230, processId);
      Assert.areEqual(1, fixture.shipIt.removals);
      Assert.areEqual(0, fixture.native.count);
    });
  }

  @TestMethod
  public stillRemovesTheJobOfALateStageWhenTheNextHandoffFailsBeforeStaging(): Promise<void> {
    return SquirrelHandoffFixture.runAsync(async fixture => {
      fixture.updater.downloadedFile = fixture.updater.packagePath;
      fixture.native.onCheck = () => undefined;
      const waiting = Assert.throwsAsync(() => fixture.handoff.handOffAsync(fixture.record()), UpdateNotStagedInTimeException);
      await Condition.waitAsync(() => fixture.timers.length === 1);
      fixture.timers[0]?.run();
      await waiting;
      await Assert.throwsAsync(() => fixture.handoff.handOffAsync(fixture.record("b3RoZXI=")), UpdateChangedBeforeHandoffException);
      const removedBeforeStage = fixture.shipIt.removals;

      fixture.native.emit("update-downloaded");

      Assert.areEqual(1, removedBeforeStage);
      Assert.areEqual(2, fixture.shipIt.removals);
      Assert.areEqual(0, fixture.native.count);
    });
  }

  @TestMethod
  public removesTheJobAndFailsWhenNoShipItProcessWaitsAfterTheStage(): Promise<void> {
    return SquirrelHandoffFixture.runAsync(async fixture => {
      fixture.updater.downloadedFile = fixture.updater.packagePath;
      fixture.shipIt.processId = null;

      const failed = await Assert.throwsAsync(() => fixture.handoff.handOffAsync(fixture.record()), ShipItNotFoundException);

      Assert.areEqual("macOS prepared the update, but nothing is waiting to install it.", failed.message);
      Assert.areEqual(1, fixture.shipIt.removals);
    });
  }

  @TestMethod
  public removesTheShipItJobWhenItsProcessCannotBeFoundAndLogsAJobThatStays(): Promise<void> {
    return SquirrelHandoffFixture.runAsync(async fixture => {
      fixture.updater.downloadedFile = fixture.updater.packagePath;
      const lookup = new Error("launchctl exited with code 1");
      fixture.shipIt.find = () => Promise.reject(lookup);
      fixture.shipIt.remove = () => Promise.reject(new Error("Boot-out failed: 5: Input/output error"));

      const failed = await Assert.throwsAsync(() => fixture.handoff.handOffAsync(fixture.record()), Error);

      Assert.areEqual(lookup, failed);
      Assert.areEqual(1, fixture.shipIt.removals);
      Assert.areEqual(JSON.stringify(["A failed handoff left its update staged: Error: Boot-out failed: 5: Input/output error"]),
        JSON.stringify(fixture.lines));
    });
  }
}
