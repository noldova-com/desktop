/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createHash } from "node:crypto";
import { mkdir, realpath, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { mock } from "node:test";

import { ExceptionOptions } from "@noldova/context.exceptions";
import { JsonException, type JsonObject } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import {
  AppImageHandoff, AppImageReplacement, DatabasesNotBackedUpException, InstallerNotHeldException, UpdateCheckerUnknownException, UpdateController, UpdateDownloadInterruptedException, UpdateDownloadMismatchException,
  UpdateFeedUnreachableException, UpdateNoLongerOfferedException, type UpdateReadyRecord, UpdateStateKind, type UpdateStatus, UpdateUnderWayException
} from "@noldova/desktop.electron";
import { FolderCreation } from "@noldova/desktop.runtime";

import { Condition } from "../fixtures/condition.fixture.js";
import { FakeDeviceFileStore } from "../fixtures/fake-device-file-store.fixture.js";
import { FakeUpdateCheckLock } from "../fixtures/fake-update-check-lock.fixture.js";
import { FakeUpdater } from "../fixtures/fake-updater.fixture.js";
import { UnwritableFolderFixture } from "../fixtures/unwritable-folder.fixture.js";

interface IScheduled {
  readonly delay: number;
  readonly run: () => void;
  isCancelled: boolean;
}

class UpdateControllerFixture {
  public static readonly CONTENT: string = "Noldova Desktop Sample 1.3.0";
  public static readonly HASH: string = createHash("sha512").update(UpdateControllerFixture.CONTENT).digest("base64");

  public readonly folder: string;
  public readonly updater: FakeUpdater;
  public readonly record: FakeDeviceFileStore = new FakeDeviceFileStore();
  public readonly lock: FakeUpdateCheckLock = new FakeUpdateCheckLock();
  public readonly published: UpdateStatus[] = [];
  public readonly posts: string[] = [];
  public readonly lines: string[] = [];
  public readonly scheduled: IScheduled[] = [];
  public post: (version: string) => Promise<boolean> = () => Promise.resolve(true);
  public readonly restarts: UpdateReadyRecord[] = [];
  public readonly failures: string[] = [];
  public restart: (record: UpdateReadyRecord) => Promise<void> = () => Promise.resolve();
  public time: number = 1_000;
  public refusal: string | null;
  public readonly controller: UpdateController;

  private constructor(folder: string, mustMove: boolean, canRestart: boolean, refusal: string | null) {
    this.folder = folder;
    this.refusal = refusal;
    this.updater = new FakeUpdater(join(folder, "pending", "Noldova Desktop Sample-linux-x64.AppImage"));
    this.controller = new UpdateController(this.updater, this.record, this.lock, "1.2.0", mustMove, () => this.refusal, t => this.published.push(t), t => {
      this.posts.push(t);
      return this.post(t);
    }, t => this.lines.push(t), () => this.time, (delay, run) => {
      const entry: IScheduled = { delay, run, isCancelled: false };
      this.scheduled.push(entry);
      return () => entry.isCancelled = true;
    }, canRestart ? t => {
      this.restarts.push(t);
      return this.restart(t);
    } : null, t => this.failures.push(t));
  }

  public static async runAsync(run: (fixture: UpdateControllerFixture) => Promise<void>, mustMove: boolean = false, isDownloaded: boolean = true, canRestart: boolean = true,
    refusal: string | null = null): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-update-controller-");
    try {
      const fixture = new UpdateControllerFixture(folder, mustMove, canRestart, refusal);
      if (isDownloaded) {
        await mkdir(join(folder, "pending"));
        await writeFile(fixture.updater.packagePath, UpdateControllerFixture.CONTENT);
      }
      await run(fixture);
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  public get kinds(): string[] {
    return this.published.map(t => t.kind);
  }

  public get pending(): IScheduled[] {
    return this.scheduled.filter(t => !t.isCancelled);
  }

  public get ready(): JsonObject {
    return { version: "1.3.0", file: this.updater.packagePath, sha512: UpdateControllerFixture.HASH, notified: false, signature: this.updater.signature };
  }

  public fire(): void {
    const entry = this.pending.at(-1);
    Assert.isDefined(entry);
    entry.isCancelled = true;
    this.time += entry.delay;
    entry.run();
  }

  public async publishedAsync(count: number): Promise<void> {
    await Condition.waitAsync(() => this.published.length >= count);
    Assert.areEqual(count, this.published.length);
  }
}

@TestClass
export class UpdateControllerTests {
  @TestMethod
  public checksThirtySecondsAfterTheStartThenEveryTenMinutes(): Promise<void> {
    return UpdateControllerFixture.runAsync(async fixture => {
      await fixture.controller.startAsync();
      const first = fixture.pending.map(t => t.delay);
      fixture.time += 5_000;
      fixture.fire();
      await fixture.publishedAsync(2);
      const second = fixture.pending.map(t => t.delay);
      fixture.fire();
      await fixture.publishedAsync(4);
      await Condition.waitAsync(() => fixture.lock.releases === 2);

      Assert.areEqual("UpToDate", fixture.controller.status.kind);
      Assert.areEqual(JSON.stringify([30_000]), JSON.stringify(first));
      Assert.areEqual(JSON.stringify([600_000]), JSON.stringify(second));
      Assert.areEqual(2, fixture.updater.checks);
      Assert.areEqual(2, fixture.lock.acquires);
      Assert.areEqual(JSON.stringify(["Checking", "UpToDate", "Checking", "UpToDate"]), JSON.stringify(fixture.kinds));
      Assert.areEqual(fixture.time, fixture.controller.status.checkedAt);
      Assert.areEqual(3, fixture.record.reads);
    });
  }

  @TestMethod
  public movesTheNextAutomaticCheckTenMinutesOnAfterARequestedOne(): Promise<void> {
    return UpdateControllerFixture.runAsync(async fixture => {
      await fixture.controller.startAsync();
      fixture.fire();
      await fixture.publishedAsync(2);
      const armed = fixture.pending;
      fixture.time += 240_000;
      fixture.controller.act("Check");
      await fixture.publishedAsync(4);
      const requestedAt = fixture.time;
      const moved = fixture.pending;
      fixture.fire();
      await fixture.publishedAsync(6);
      const automaticAt = fixture.time;
      fixture.fire();
      await fixture.publishedAsync(8);

      Assert.areEqual(1, armed.length);
      Assert.isTrue(armed.every(t => t.isCancelled));
      Assert.areEqual(JSON.stringify([600_000]), JSON.stringify(moved.map(t => t.delay)));
      Assert.areEqual(JSON.stringify([240_000, 600_000, 600_000]), JSON.stringify([requestedAt - 31_000, automaticAt - requestedAt, fixture.time - automaticAt]));
      Assert.areEqual(4, fixture.updater.checks);
    });
  }

  @TestMethod
  public keepsTheAtStartCheckWhenChecksTurnOnlyAtStartAfterARequestedCheckMovedTheFirst(): Promise<void> {
    return UpdateControllerFixture.runAsync(async fixture => {
      await fixture.controller.startAsync();
      fixture.time += 10_000;
      fixture.controller.act("Check");
      await fixture.publishedAsync(2);
      const moved = fixture.pending.map(t => t.delay);
      fixture.controller.follow("AtStart");
      const atStart = fixture.pending.map(t => t.delay);
      fixture.fire();
      await fixture.publishedAsync(4);

      Assert.areEqual(JSON.stringify([[600_000], [20_000]]), JSON.stringify([moved, atStart]));
      Assert.areEqual(2, fixture.updater.checks);
      Assert.areEqual(0, fixture.pending.length);
    });
  }

  @TestMethod
  public keepsTheFirstCheckForARequestedCheckBeforeTheStartOrWhileChecksAreOnlyAtStart(): Promise<void> {
    return UpdateControllerFixture.runAsync(async fixture => {
      fixture.controller.act("Check");
      await fixture.publishedAsync(2);
      await fixture.controller.startAsync();
      const afterStart = fixture.pending.map(t => t.delay);
      fixture.controller.follow("AtStart");
      const atStart = fixture.pending;
      fixture.controller.act("Check");
      await fixture.publishedAsync(4);

      Assert.areEqual(JSON.stringify([30_000]), JSON.stringify(afterStart));
      Assert.areEqual(JSON.stringify([30_000]), JSON.stringify(fixture.pending.map(t => t.delay)));
      Assert.isTrue(atStart.every(t => !t.isCancelled));
      Assert.areEqual(2, fixture.scheduled.length);
    });
  }

  @TestMethod
  public downloadsWhatACheckFindsThenRecordsItWithItsSignatureAndPostsItOnce(): Promise<void> {
    return UpdateControllerFixture.runAsync(async fixture => {
      fixture.updater.check = () => Promise.resolve("1.3.0");
      fixture.updater.signature = "c2lnbmF0dXJl";
      fixture.updater.download = onProgress => {
        onProgress(-3);
        onProgress(0);
        onProgress(40);
        onProgress(140);
        return Promise.resolve(fixture.updater.packagePath);
      };
      await fixture.controller.startAsync();

      const started = fixture.controller.act("Check");
      await Condition.waitAsync(() => fixture.record.writes.length === 2 && fixture.lock.releases === 1);
      await fixture.controller.notifyAsync();

      Assert.isTrue(started);
      Assert.areEqual(JSON.stringify(["Checking", "Downloading", "Downloading", "Downloading", "Downloading", "Ready"]), JSON.stringify(fixture.kinds));
      Assert.areEqual(JSON.stringify([null, null, 0, 40, 100, null]), JSON.stringify(fixture.published.map(t => t.progress)));
      Assert.areEqual(JSON.stringify({ kind: "Ready", version: "1.3.0", progress: null, checkedAt: 1_000, reason: null, mustMove: false }), JSON.stringify(fixture.controller.status.toJson()));
      Assert.areEqual(JSON.stringify(["1.3.0"]), JSON.stringify(fixture.posts));
      Assert.areEqual(JSON.stringify(["1.3.0"]), JSON.stringify(fixture.updater.downloadedVersions));
      Assert.areEqual(JSON.stringify([fixture.ready, { ...fixture.ready, notified: true }]), JSON.stringify(fixture.record.writes));
    });
  }

  @TestMethod
  public onlyShowsANewerVersionAsAvailableWhenAppMustMove(): Promise<void> {
    return UpdateControllerFixture.runAsync(async fixture => {
      fixture.updater.check = () => Promise.resolve("1.3.0");
      await fixture.controller.startAsync();

      fixture.controller.act("Check");
      await fixture.publishedAsync(2);
      const again = fixture.controller.act("Check");
      await fixture.publishedAsync(4);

      Assert.isTrue(again);
      Assert.areEqual(JSON.stringify({ kind: "Available", version: "1.3.0", progress: null, checkedAt: 1_000, reason: null, mustMove: true }), JSON.stringify(fixture.controller.status.toJson()));
      Assert.areEqual(0, fixture.updater.downloads);
    }, true);
  }

  @TestMethod
  public onlyShowsAnUpdateAnotherMainProcessMadeReadyAsAvailableWhenAppMustMoveAndKeepsItsRecord(): Promise<void> {
    return UpdateControllerFixture.runAsync(async fixture => {
      fixture.record.kept = fixture.ready;
      await fixture.controller.startAsync();
      const restarted = fixture.controller.act("Restart");
      await fixture.controller.notifyAsync();
      fixture.controller.act("Check");
      await fixture.publishedAsync(3);

      Assert.isFalse(restarted);
      Assert.areEqual(JSON.stringify(["Available", "Checking", "Available"]), JSON.stringify(fixture.kinds));
      Assert.areEqual(JSON.stringify({ kind: "Available", version: "1.3.0", progress: null, checkedAt: 1_000, reason: null, mustMove: true }), JSON.stringify(fixture.controller.status.toJson()));
      Assert.areEqual(JSON.stringify(fixture.ready), JSON.stringify(fixture.record.kept));
      Assert.areEqual(JSON.stringify(["1.3.0"]), JSON.stringify([...new Set(fixture.updater.formatted)]));
      Assert.areEqual(JSON.stringify([0, 0, 1, 0]), JSON.stringify([fixture.restarts.length, fixture.posts.length, fixture.updater.checks, fixture.updater.downloads]));
    }, true, true, true, "This copy can't install updates.");
  }

  @TestMethod
  public showsWhyANewerVersionCannotBeInstalledWithoutDownloadingIt(): Promise<void> {
    return UpdateControllerFixture.runAsync(async fixture => {
      fixture.updater.check = () => Promise.resolve("1.3.0");
      await fixture.controller.startAsync();

      fixture.controller.act("Check");
      await fixture.publishedAsync(2);

      Assert.areEqual(JSON.stringify({ kind: "Failed", version: null, progress: null, checkedAt: 1_000, reason: "This copy can't install updates.", mustMove: false }),
        JSON.stringify(fixture.controller.status.toJson()));
      Assert.areEqual(0, fixture.updater.downloads);
    }, false, true, true, "This copy can't install updates.");
  }

  @TestMethod
  public async asksAgainAtEachCheckWhetherThisCopyCanInstallAnUpdate(): Promise<void> {
    await UpdateControllerFixture.runAsync(async fixture => {
      fixture.updater.check = () => Promise.resolve("1.3.0");
      await fixture.controller.startAsync();

      fixture.controller.act("Check");
      await Condition.waitAsync(() => fixture.controller.status.kind === UpdateStateKind.Failed);
      const [reason, downloads] = [fixture.controller.status.reason, fixture.updater.downloads];
      fixture.refusal = null;
      fixture.controller.act("Check");
      await Condition.waitAsync(() => fixture.controller.status.kind === UpdateStateKind.Ready);

      Assert.areEqual("This system has no installer.", reason);
      Assert.areEqual(0, downloads);
      Assert.areEqual(1, fixture.updater.downloads);
    }, false, true, true, "This system has no installer.");
  }

  @TestMethod
  public async refusesAnAppImageWhoseFolderCannotBeWrittenBeforeDownloadingAnything(): Promise<void> {
    const folder = await realpath(await FolderCreation.createTemporaryAsync("desktop-unwritable-app-image-"));
    try {
      const image = join(folder, "Noldova Desktop Sample.AppImage");
      await writeFile(image, "Noldova Desktop Sample 1.2.0");
      const replacement = new AppImageReplacement(image, () => undefined);
      let refusal: string | null = null;
      {
        using _folder = new UnwritableFolderFixture(folder);
        refusal = new AppImageHandoff(replacement, () => Promise.resolve(null), replacement.refusal).refusal;
      }
      Assert.isTrue(refusal?.startsWith(`The folder ${folder} cannot be written, `) === true, String(refusal));

      await UpdateControllerFixture.runAsync(async fixture => {
        fixture.updater.check = () => Promise.resolve("1.3.0");
        await fixture.controller.startAsync();

        fixture.controller.act("Check");
        await fixture.publishedAsync(2);

        Assert.areEqual(JSON.stringify({ kind: "Failed", version: null, progress: null, checkedAt: 1_000, reason: refusal, mustMove: false }),
          JSON.stringify(fixture.controller.status.toJson()));
        Assert.areEqual(0, fixture.updater.downloads);
        Assert.isFalse(fixture.published.some(t => t.kind === UpdateStateKind.Downloading), JSON.stringify(fixture.published.map(t => t.kind)));
      }, false, true, true, refusal);
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  @TestMethod
  public showsAnUpdateAnotherMainProcessReadiedAsFailedWithTheReasonItCannotBeInstalled(): Promise<void> {
    return UpdateControllerFixture.runAsync(async fixture => {
      await fixture.controller.startAsync();
      fixture.record.kept = fixture.ready;

      fixture.controller.act("Check");
      await fixture.publishedAsync(2);

      Assert.areEqual(JSON.stringify({ kind: "Failed", version: null, progress: null, checkedAt: null, reason: "This copy can't install updates.", mustMove: false }),
        JSON.stringify(fixture.controller.status.toJson()));
      Assert.areEqual(0, fixture.updater.checks);
    }, false, true, true, "This copy can't install updates.");
  }

  @TestMethod
  public showsAReadyRecordItCannotInstallAsFailedWithTheReasonAndNeitherPostsNorRestartsIt(): Promise<void> {
    return UpdateControllerFixture.runAsync(async fixture => {
      fixture.record.kept = fixture.ready;
      await fixture.controller.startAsync();
      await fixture.controller.notifyAsync();

      const restarted = fixture.controller.act("Restart");

      Assert.isFalse(restarted);
      Assert.areEqual(JSON.stringify([{ kind: "Failed", version: null, progress: null, checkedAt: null, reason: "This copy can't install updates.", mustMove: false }]),
        JSON.stringify(fixture.published.map(t => t.toJson())));
      Assert.areEqual(0, fixture.posts.length);
      Assert.areEqual(0, fixture.restarts.length);
    }, false, true, true, "This copy can't install updates.");
  }

  @TestMethod
  public refusesActionsOtherThanACheckAndChecksWhileBusyOrStopped(): Promise<void> {
    return UpdateControllerFixture.runAsync(async fixture => {
      const check = Promise.withResolvers<string | null>();
      fixture.updater.check = () => check.promise;
      await fixture.controller.startAsync();

      const restart = fixture.controller.act("Restart");
      const first = fixture.controller.act("Check");
      const whileChecking = fixture.controller.act("Check");
      check.resolve(null);
      await fixture.publishedAsync(2);
      fixture.controller.stop();
      const stopped = fixture.controller.act("Check");

      Assert.isFalse(restart);
      Assert.isTrue(first);
      Assert.isFalse(whileChecking);
      Assert.isFalse(stopped);
      Assert.areEqual(1, fixture.updater.checks);
      Assert.areEqual(1, fixture.updater.cancels);
      Assert.areEqual(0, fixture.pending.length);
    });
  }

  @TestMethod
  public restartsToInstallTheReadyUpdateOneRestartAtATime(): Promise<void> {
    return UpdateControllerFixture.runAsync(async fixture => {
      const first = Promise.withResolvers<void>();
      fixture.record.kept = { ...fixture.ready, notified: true };
      fixture.restart = () => first.promise;
      await fixture.controller.startAsync();

      const started = fixture.controller.act("Restart");
      const during = fixture.controller.act("Restart");
      const check = fixture.controller.act("Check");
      first.resolve();
      await Condition.waitAsync(() => fixture.controller.act("Restart"));
      await Condition.waitAsync(() => fixture.restarts.length === 2);

      Assert.isTrue(started);
      Assert.isFalse(during);
      Assert.isFalse(check);
      Assert.areEqual(JSON.stringify(["1.3.0", "1.3.0"]), JSON.stringify(fixture.restarts.map(t => t.version)));
      Assert.areEqual(fixture.updater.packagePath, fixture.restarts[0]?.file);
      Assert.areEqual(JSON.stringify(["Ready"]), JSON.stringify(fixture.kinds));
    });
  }

  @TestMethod
  public async refusesARestartWithoutAReadyUpdateOrARestartOrWhileItMustMoveOrOnceStopped(): Promise<void> {
    const refused: boolean[] = [];
    await UpdateControllerFixture.runAsync(async fixture => {
      await fixture.controller.startAsync();
      refused.push(fixture.controller.act("Restart"));
    });
    await UpdateControllerFixture.runAsync(async fixture => {
      fixture.record.kept = fixture.ready;
      await fixture.controller.startAsync();
      refused.push(fixture.controller.act("Restart"));
    }, false, true, false);
    await UpdateControllerFixture.runAsync(async fixture => {
      fixture.record.kept = fixture.ready;
      await fixture.controller.startAsync();
      refused.push(fixture.controller.act("Restart"));
      Assert.areEqual(0, fixture.restarts.length);
    }, true);
    await UpdateControllerFixture.runAsync(async fixture => {
      fixture.record.kept = fixture.ready;
      await fixture.controller.startAsync();
      fixture.controller.stop();
      refused.push(fixture.controller.act("Restart"));
      Assert.areEqual(0, fixture.restarts.length);
    });

    Assert.areEqual(JSON.stringify([false, false, false, false]), JSON.stringify(refused));
  }

  @TestMethod
  public keepsTheUpdateReadyWithTheReasonOfARestartThatFailsUntilTheNextRestart(): Promise<void> {
    return UpdateControllerFixture.runAsync(async fixture => {
      fixture.record.kept = { ...fixture.ready, notified: true };
      await fixture.controller.startAsync();
      const reasons: (string | null)[] = [];

      for (const failure of [new UpdateUnderWayException(), new InstallerNotHeldException(32),
        new UpdateFeedUnreachableException(), new Error("EPERM")]) {
        fixture.restart = () => Promise.reject(failure);
        const count = fixture.published.length + (Object.isNull(fixture.controller.status.reason) ? 1 : 2);
        fixture.controller.act("Restart");
        await fixture.publishedAsync(count);
        reasons.push(fixture.controller.status.reason);
      }
      const failed = fixture.controller.status.toJson();
      fixture.restart = () => Promise.resolve();
      const count = fixture.published.length;
      fixture.controller.act("Restart");
      await fixture.publishedAsync(count + 1);
      await Condition.waitAsync(() => fixture.controller.act("Restart"));
      await Condition.waitAsync(() => fixture.restarts.length === 6);

      Assert.areEqual(JSON.stringify([
        "Another update of Noldova Desktop Sample is under way.",
        "The update's installer couldn't be held unchanged for its start (Windows error 32).",
        "Noldova Desktop Sample couldn't reach its update feed.",
        "The update stopped on an unexpected error."
      ]), JSON.stringify(reasons));
      Assert.areEqual(JSON.stringify(reasons), JSON.stringify(fixture.failures));
      Assert.areEqual(JSON.stringify({ kind: "Ready", version: "1.3.0", progress: null, checkedAt: null, reason: "The update stopped on an unexpected error.", mustMove: false }),
        JSON.stringify(failed));
      Assert.isNull(fixture.controller.status.reason);
      Assert.areEqual(6, fixture.restarts.length);
      Assert.areEqual(0, fixture.record.deletes);
    });
  }

  @TestMethod
  public dropsAReadyUpdateThatIsNoLongerCurrentSoChecksRunAgain(): Promise<void> {
    return UpdateControllerFixture.runAsync(async fixture => {
      fixture.record.kept = { ...fixture.ready, notified: true };
      fixture.record.deleteFailure = new Error("EBUSY");
      await fixture.controller.startAsync();
      fixture.restart = () => Promise.reject(new UpdateNoLongerOfferedException("1.3.0"));

      fixture.controller.act("Restart");
      await Condition.waitAsync(() => fixture.failures.length > 0);
      const failed = fixture.controller.status.toJson();
      const restarted = fixture.controller.act("Restart");
      const checked = fixture.controller.act("Check");

      Assert.areEqual(JSON.stringify({ kind: "Failed", version: null, progress: null, checkedAt: null, reason: "The update feed no longer offers version 1.3.0.", mustMove: false }),
        JSON.stringify(failed));
      Assert.isTrue(fixture.lines.some(t => t.includes("EBUSY")));
      Assert.areEqual(JSON.stringify(["The update feed no longer offers version 1.3.0."]), JSON.stringify(fixture.failures));
      Assert.isFalse(restarted);
      Assert.isTrue(checked);
      Assert.areEqual(1, fixture.record.deletes);
      Assert.areEqual(1, fixture.restarts.length);
    });
  }

  @TestMethod
  public logsTheCauseOfAFailureOnceWithItsReason(): Promise<void> {
    return UpdateControllerFixture.runAsync(async fixture => {
      await fixture.controller.startAsync();
      const failures = [
        new UpdateDownloadInterruptedException(new ExceptionOptions(new Error("EACCES: permission denied"))),
        new DatabasesNotBackedUpException("/data", new Error("EACCES: permission denied")),
        new UpdateDownloadInterruptedException(new ExceptionOptions("ENOSPC"))
      ];

      for (const [index, failure] of failures.entries()) {
        fixture.updater.check = () => Promise.reject(failure);
        fixture.controller.act("Check");
        await Condition.waitAsync(() => fixture.lines.length === index + 1);
      }

      Assert.areEqual(JSON.stringify([
        "The update failed: The download was interrupted. (EACCES: permission denied)",
        "The update failed: Noldova Desktop Sample couldn't back up the databases of /data, so the update didn't start: EACCES: permission denied",
        "The update failed: The download was interrupted. (ENOSPC)"
      ]), JSON.stringify(fixture.lines));
      Assert.areEqual("The download was interrupted.", fixture.controller.status.reason);
    });
  }

  @TestMethod
  public showsTheReasonOfARequestedCheckThatFailsAndKeepsTheStateOfAnAutomaticOne(): Promise<void> {
    return UpdateControllerFixture.runAsync(async fixture => {
      await fixture.controller.startAsync();
      fixture.fire();
      await fixture.publishedAsync(2);
      fixture.updater.check = () => Promise.reject(new UpdateFeedUnreachableException());

      fixture.fire();
      await fixture.publishedAsync(4);
      const automatic = fixture.controller.status.toJson();
      fixture.updater.check = () => Promise.reject(new Error("unexpected\r\n  in the feed"));
      fixture.controller.act("Check");
      await fixture.publishedAsync(6);

      Assert.areEqual(JSON.stringify({ kind: "UpToDate", version: null, progress: null, checkedAt: 31_000, reason: "Noldova Desktop Sample couldn't reach its update feed.", mustMove: false }), JSON.stringify(automatic));
      Assert.areEqual(JSON.stringify({ kind: "Failed", version: null, progress: null, checkedAt: 31_000, reason: "The update stopped on an unexpected error.", mustMove: true }),
        JSON.stringify(fixture.controller.status.toJson()));
      Assert.areEqual(JSON.stringify(["The update failed: Noldova Desktop Sample couldn't reach its update feed.", "The update failed: Error: unexpected in the feed"]), JSON.stringify(fixture.lines));
    }, true);
  }

  @TestMethod
  public skipsACheckWhileAnotherMainProcessOfTheInstallationChecks(): Promise<void> {
    return UpdateControllerFixture.runAsync(async fixture => {
      await fixture.controller.startAsync();
      fixture.fire();
      await fixture.publishedAsync(2);
      const before = fixture.controller.status;
      fixture.lock.acquire = () => Promise.resolve(false);

      fixture.fire();
      await fixture.publishedAsync(4);
      const automatic = fixture.controller.status;
      fixture.controller.act("Check");
      await fixture.publishedAsync(6);

      Assert.areEqual(before, automatic);
      Assert.areEqual(JSON.stringify({ kind: "Failed", version: null, progress: null, checkedAt: 31_000, reason: "Another Noldova Desktop Sample is checking for updates.", mustMove: false }),
        JSON.stringify(fixture.controller.status.toJson()));
      Assert.areEqual(1, fixture.updater.checks);
      Assert.areEqual(1, fixture.lock.releases);
    });
  }

  @TestMethod
  public failsACheckWhoseLockFailsAndLogsALockItCannotRelease(): Promise<void> {
    return UpdateControllerFixture.runAsync(async fixture => {
      await fixture.controller.startAsync();
      fixture.lock.acquire = () => Promise.reject(new UpdateCheckerUnknownException());

      fixture.controller.act("Check");
      await fixture.publishedAsync(2);
      const failed = fixture.controller.status.reason;
      fixture.lock.acquire = () => Promise.resolve(true);
      fixture.lock.release = () => Promise.reject(new Error("EBUSY"));
      fixture.controller.act("Check");
      await Condition.waitAsync(() => fixture.lines.length === 2);

      Assert.areEqual("The main process could not identify its own process, so it cannot check for updates.", failed);
      Assert.areEqual("UpToDate", fixture.controller.status.kind);
      Assert.areEqual("The update check could not let go of its lock: Error: EBUSY", fixture.lines[1]);
    });
  }

  @TestMethod
  public downloadsNothingForACheckThatEndsOnceStopped(): Promise<void> {
    return UpdateControllerFixture.runAsync(async fixture => {
      const check = Promise.withResolvers<string | null>();
      fixture.updater.check = () => check.promise;
      await fixture.controller.startAsync();

      fixture.controller.act("Check");
      await Condition.waitAsync(() => fixture.updater.checks === 1);
      fixture.controller.stop();
      check.resolve("1.3.0");
      await Condition.waitAsync(() => fixture.lock.releases === 1);

      Assert.areEqual(0, fixture.updater.downloads);
      Assert.areEqual(JSON.stringify(["Checking"]), JSON.stringify(fixture.kinds));
      Assert.areEqual(1, fixture.updater.cancels);
    });
  }

  @TestMethod
  public checksNothingWhenStoppedWhileTakingTheLock(): Promise<void> {
    return UpdateControllerFixture.runAsync(async fixture => {
      const acquire = Promise.withResolvers<boolean>();
      fixture.lock.acquire = () => acquire.promise;
      await fixture.controller.startAsync();

      fixture.controller.act("Check");
      fixture.controller.stop();
      acquire.resolve(true);
      await Condition.waitAsync(() => fixture.lock.releases === 1);

      Assert.areEqual(0, fixture.updater.checks);
      Assert.areEqual(1, fixture.record.reads);
      Assert.areEqual(JSON.stringify(["Checking"]), JSON.stringify(fixture.kinds));
    });
  }

  @TestMethod
  public async publishesNothingForALockOrCheckThatFailsOnceStopped(): Promise<void> {
    const cases: [(fixture: UpdateControllerFixture, failure: Promise<boolean>) => void, number, number][] = [
      [(fixture, failure) => fixture.lock.acquire = () => failure.then(() => Promise.reject(new Error("EACCES"))), 0, 1],
      [(fixture, failure) => fixture.lock.acquire = () => failure.then(() => false), 0, 0],
      [(fixture, failure) => fixture.updater.check = () => failure.then(() => Promise.reject(new UpdateFeedUnreachableException())), 1, 1]
    ];

    for (const [arrange, checks, lines] of cases)
      await UpdateControllerFixture.runAsync(async fixture => {
        const failure = Promise.withResolvers<boolean>();
        arrange(fixture, failure.promise);
        await fixture.controller.startAsync();

        fixture.controller.act("Check");
        await Condition.waitAsync(() => fixture.lock.acquires === 1 && fixture.updater.checks === checks);
        fixture.controller.stop();
        failure.resolve(true);
        await Condition.waitAsync(() => fixture.lines.length === lines);
        await new Promise(resolve => setImmediate(resolve));

        Assert.areEqual(JSON.stringify(["Checking"]), JSON.stringify(fixture.kinds));
        Assert.areEqual("Checking", fixture.controller.status.kind);
        Assert.areEqual(checks, fixture.lock.releases);
      });
  }

  @TestMethod
  public adoptsAReadyUpdateAnotherMainProcessRecordedAndKeepsARecordItCannotUse(): Promise<void> {
    return UpdateControllerFixture.runAsync(async fixture => {
      await fixture.controller.startAsync();
      fixture.record.kept = { ...fixture.ready, version: "1.2.0" };

      fixture.controller.act("Check");
      await fixture.publishedAsync(2);
      await Condition.waitAsync(() => fixture.lock.releases === 1);
      const kept = fixture.record.kept;
      fixture.record.kept = { ...fixture.ready, notified: true };
      fixture.controller.act("Check");
      await Condition.waitAsync(() => fixture.lock.releases === 2);
      await fixture.controller.notifyAsync();

      Assert.areEqual(JSON.stringify({ ...fixture.ready, version: "1.2.0" }), JSON.stringify(kept));
      Assert.areEqual(2, fixture.updater.checks);
      Assert.areEqual(0, fixture.record.deletes);
      Assert.areEqual(JSON.stringify(["Checking", "UpToDate", "Checking", "Ready", "Ready", "Ready"]), JSON.stringify(fixture.kinds));
      Assert.areEqual(JSON.stringify({ kind: "Ready", version: "1.3.0", progress: null, checkedAt: 1_000, reason: null, mustMove: false }), JSON.stringify(fixture.controller.status.toJson()));
      Assert.areEqual(0, fixture.updater.downloads);
      Assert.areEqual(0, fixture.posts.length);
      Assert.areEqual(0, fixture.lines.length);
      Assert.areEqual(2, fixture.lock.releases);
    });
  }

  @TestMethod
  public async keepsNothingFromADownloadThatEndsOnceStopped(): Promise<void> {
    for (const isFinished of [true, false])
      await UpdateControllerFixture.runAsync(async fixture => {
        const download = Promise.withResolvers<string>();
        fixture.updater.check = () => Promise.resolve("1.3.0");
        fixture.updater.download = () => download.promise;
        await fixture.controller.startAsync();

        fixture.controller.act("Check");
        await fixture.publishedAsync(2);
        fixture.controller.stop();
        if (isFinished)
          download.resolve(fixture.updater.packagePath);
        else
          download.reject(new UpdateDownloadInterruptedException());
        await Condition.waitAsync(() => fixture.lock.releases === 1);

        Assert.areEqual(JSON.stringify(["Checking", "Downloading"]), JSON.stringify(fixture.kinds));
        Assert.areEqual(0, fixture.record.writes.length);
        Assert.areEqual(0, fixture.posts.length);
        Assert.areEqual(0, fixture.lines.length);
      });
  }

  @TestMethod
  public failsADownloadThatBreaksOrCannotBeHashed(): Promise<void> {
    return UpdateControllerFixture.runAsync(async fixture => {
      fixture.updater.check = () => Promise.resolve("1.3.0");
      fixture.updater.download = () => Promise.reject(new UpdateDownloadMismatchException());
      await fixture.controller.startAsync();

      fixture.controller.act("Check");
      await fixture.publishedAsync(3);
      const broken = fixture.controller.status.toJson();
      fixture.updater.download = () => Promise.resolve(join(fixture.folder, "gone.AppImage"));
      fixture.controller.act("Check");
      await fixture.publishedAsync(6);

      Assert.areEqual(JSON.stringify({ kind: "Failed", version: null, progress: null, checkedAt: 1_000, reason: "The download doesn't match the release.", mustMove: false }), JSON.stringify(broken));
      Assert.areEqual("The update stopped on an unexpected error.", fixture.controller.status.reason);
      Assert.areEqual(0, fixture.record.writes.length);
      Assert.areEqual(0, fixture.posts.length);
    });
  }

  @TestMethod
  public staysReadyWhenTheRecordCannotBeWrittenAndLogsIt(): Promise<void> {
    return UpdateControllerFixture.runAsync(async fixture => {
      fixture.updater.check = () => Promise.resolve("1.3.0");
      fixture.record.writeFailure = new Error("EACCES");
      await fixture.controller.startAsync();

      fixture.controller.act("Check");
      await Condition.waitAsync(() => fixture.lines.length === 2);

      Assert.areEqual("Ready", fixture.controller.status.kind);
      Assert.areEqual(JSON.stringify(["1.3.0"]), JSON.stringify(fixture.posts));
      Assert.areEqual(JSON.stringify([
        "The ready update could not be recorded, so it downloads again after a restart: Error: EACCES",
        "The ready update's notification could not be posted or recorded: Error: EACCES"
      ]), JSON.stringify(fixture.lines));
    });
  }

  @TestMethod
  public showsAReadyRecordAtTheStartWithoutTheNetworkAndPostsItUntilTheRuntimeTakesIt(): Promise<void> {
    return UpdateControllerFixture.runAsync(async fixture => {
      fixture.record.kept = { ...fixture.ready, version: "1.10.0" };
      fixture.post = () => Promise.resolve(false);

      await fixture.controller.startAsync();
      await fixture.controller.notifyAsync();
      const refused = fixture.record.writes.length;
      fixture.post = () => Promise.resolve(true);
      await fixture.controller.notifyAsync();
      await fixture.controller.notifyAsync();

      Assert.areEqual(JSON.stringify({ kind: "Ready", version: "1.10.0", progress: null, checkedAt: null, reason: null, mustMove: false }), JSON.stringify(fixture.controller.status.toJson()));
      Assert.areEqual(0, refused);
      Assert.areEqual(JSON.stringify(["1.10.0", "1.10.0"]), JSON.stringify(fixture.posts));
      Assert.areEqual(JSON.stringify([{ ...fixture.ready, version: "1.10.0", notified: true }]), JSON.stringify(fixture.record.writes));
      Assert.areEqual(0, fixture.updater.checks);
      Assert.areEqual(1, fixture.pending.length);
    });
  }

  @TestMethod
  public postsAgainWhenAskedDuringAPostThatFails(): Promise<void> {
    return UpdateControllerFixture.runAsync(async fixture => {
      const first = Promise.withResolvers<boolean>();
      fixture.record.kept = fixture.ready;
      fixture.post = () => first.promise;
      await fixture.controller.startAsync();

      const posting = fixture.controller.notifyAsync();
      await Condition.waitAsync(() => fixture.posts.length === 1);
      const during = fixture.controller.notifyAsync();
      const again = fixture.controller.notifyAsync();
      fixture.post = () => Promise.resolve(true);
      first.resolve(false);
      await Promise.all([posting, during, again]);

      Assert.areEqual(JSON.stringify(["1.3.0", "1.3.0"]), JSON.stringify(fixture.posts));
      Assert.areEqual(JSON.stringify([{ ...fixture.ready, notified: true }]), JSON.stringify(fixture.record.writes));
    });
  }

  @TestMethod
  public postsNothingThatAnotherMainProcessHasPosted(): Promise<void> {
    return UpdateControllerFixture.runAsync(async fixture => {
      fixture.record.kept = fixture.ready;
      await fixture.controller.startAsync();
      fixture.record.kept = { ...fixture.ready, notified: true };

      await fixture.controller.notifyAsync();
      await fixture.controller.notifyAsync();

      Assert.areEqual(0, fixture.posts.length);
      Assert.areEqual(2, fixture.record.reads);
      Assert.areEqual("Ready", fixture.controller.status.kind);
    });
  }

  @TestMethod
  public postsARecordThatAnotherMainProcessRemovedButNotOneItReplacedWithANewer(): Promise<void> {
    return UpdateControllerFixture.runAsync(async fixture => {
      fixture.record.kept = fixture.ready;
      fixture.post = () => Promise.resolve(false);
      await fixture.controller.startAsync();
      fixture.record.kept = { ...fixture.ready, version: "1.4.0", notified: true };

      await fixture.controller.notifyAsync();
      fixture.record.kept = null;
      await fixture.controller.notifyAsync();

      Assert.areEqual(JSON.stringify(["1.3.0"]), JSON.stringify(fixture.posts));
    });
  }

  @TestMethod
  public logsAPostThatFails(): Promise<void> {
    return UpdateControllerFixture.runAsync(async fixture => {
      fixture.record.kept = fixture.ready;
      fixture.post = () => Promise.reject(new Error("closed"));

      await fixture.controller.startAsync();
      await fixture.controller.notifyAsync();

      Assert.areEqual(JSON.stringify(["The ready update's notification could not be posted or recorded: Error: closed"]), JSON.stringify(fixture.lines));
    });
  }

  @TestMethod
  public postsNothingWithoutAReadyUpdateOrForOneAlreadyPosted(): Promise<void> {
    return UpdateControllerFixture.runAsync(async fixture => {
      await fixture.controller.notifyAsync();
      fixture.record.kept = { ...fixture.ready, notified: true };

      await fixture.controller.startAsync();
      await fixture.controller.notifyAsync();

      Assert.areEqual("Ready", fixture.controller.status.kind);
      Assert.areEqual(0, fixture.posts.length);
    });
  }

  @TestMethod
  public postsNothingOnceStopped(): Promise<void> {
    return UpdateControllerFixture.runAsync(async fixture => {
      fixture.record.kept = fixture.ready;
      await fixture.controller.startAsync();

      fixture.controller.stop();
      await fixture.controller.notifyAsync();

      Assert.areEqual("Ready", fixture.controller.status.kind);
      Assert.areEqual(0, fixture.posts.length);
    });
  }

  @TestMethod
  public async removesARecordThatIsInstalledChangedElsewhereOrUnreadable(): Promise<void> {
    const lines: string[] = [];
    const cases: [(fixture: UpdateControllerFixture) => JsonObject, boolean][] = [
      [t => ({ ...t.ready, version: "1.2.0" }), true],
      [t => ({ ...t.ready, version: "1.1.9" }), true],
      [t => ({ ...t.ready, sha512: "b3RoZXI=" }), true],
      [t => t.ready, false],
      [t => ({ ...t.ready, file: join(t.folder, "Noldova Desktop Sample-linux-x64.AppImage") }), true],
      [() => ({ version: "1.3.0" }), true]
    ];

    for (const [create, isDownloaded] of cases)
      await UpdateControllerFixture.runAsync(async fixture => {
        fixture.record.kept = create(fixture);
        await fixture.controller.startAsync();
        Assert.areEqual("UpToDate", fixture.controller.status.kind);
        Assert.areEqual(1, fixture.record.deletes);
        lines.push(...fixture.lines);
      }, false, isDownloaded);

    Assert.areEqual("The ready update's record was removed, since version 1.2.0 is no newer than the installed one.", lines[0]);
    Assert.areEqual("The ready update's record was removed, since version 1.1.9 is no newer than the installed one.", lines[1]);
    Assert.areEqual("The ready update's record was removed, since the downloaded file has changed or is gone.", lines[2]);
    Assert.areEqual("The ready update's record was removed, since the downloaded file has changed or is gone.", lines[3]);
    Assert.areEqual("The ready update's record was removed, since its file is not the package in the updater's cache.", lines[4]);
    Assert.isTrue(lines[5]?.startsWith("The ready update's record was removed, since JsonException:") === true);
    Assert.areEqual(6, lines.length);
  }

  @TestMethod
  public logsARecordItCannotRemove(): Promise<void> {
    return UpdateControllerFixture.runAsync(async fixture => {
      fixture.record.readFailure = new JsonException("Damaged", "$");
      fixture.record.deleteFailure = new Error("EPERM");

      await fixture.controller.startAsync();

      Assert.areEqual(JSON.stringify([
        "The ready update's record was removed, since JsonException: $: Damaged.",
        "The ready update's record was removed, since Error: EPERM."
      ]), JSON.stringify(fixture.lines));
      Assert.areEqual(1, fixture.pending.length);
    });
  }

  @TestMethod
  public leavesARecordItCannotReadNowInPlace(): Promise<void> {
    return UpdateControllerFixture.runAsync(async fixture => {
      fixture.record.kept = fixture.ready;
      fixture.record.readFailure = new Error("EIO: i/o error");

      await fixture.controller.startAsync();

      Assert.areEqual(JSON.stringify(["The ready update's record could not be read, so it stays, and no update is looked for until it can be: Error: EIO: i/o error"]), JSON.stringify(fixture.lines));
      Assert.areEqual(0, fixture.record.deletes);
      Assert.areEqual(JSON.stringify(fixture.ready), JSON.stringify(fixture.record.kept));
    });
  }

  @TestMethod
  public leavesAHeldPackageAloneWhileItsRecordCannotBeReadAndOffersItOnceItCan(): Promise<void> {
    return UpdateControllerFixture.runAsync(async fixture => {
      const drops = mock.method(fixture.updater, "dropHeldAsync");
      await mkdir(dirname(fixture.updater.heldPath));
      await writeFile(fixture.updater.heldPath, UpdateControllerFixture.CONTENT);
      const record = { ...fixture.ready, file: fixture.updater.heldPath };
      fixture.record.kept = record;
      fixture.record.readFailure = new Error("EIO: i/o error");
      fixture.updater.check = () => Promise.resolve("1.4.0");
      await fixture.controller.startAsync();

      fixture.fire();
      await Condition.waitAsync(() => fixture.lock.releases === 1);
      fixture.controller.act("Check");
      await Condition.waitAsync(() => fixture.lock.releases === 2);
      const unread = [fixture.controller.status.kind, fixture.updater.checks, fixture.updater.downloads, drops.mock.callCount(), fixture.record.writes.length, fixture.record.deletes];
      const kept = JSON.stringify(fixture.record.kept);
      fixture.record.readFailure = undefined;
      fixture.updater.check = () => Promise.resolve(null);
      fixture.controller.act("Check");
      await Condition.waitAsync(() => fixture.lock.releases === 3);

      Assert.areEqual(JSON.stringify(["Failed", 0, 0, 0, 0, 0]), JSON.stringify(unread));
      Assert.areEqual(JSON.stringify(record), kept);
      Assert.areEqual("Ready 1.3.0 1", `${fixture.controller.status.kind} ${fixture.controller.status.version} ${fixture.updater.checks}`);
      Assert.areEqual(0, drops.mock.callCount());
    }, false, false);
  }

  @TestMethod
  public leavesTheRecordOfAStaleUpdateInPlaceWhenItCannotBeRead(): Promise<void> {
    return UpdateControllerFixture.runAsync(async fixture => {
      fixture.record.kept = fixture.ready;
      fixture.restart = () => {
        fixture.record.readFailure = new Error("EIO: i/o error");
        return Promise.reject(new UpdateNoLongerOfferedException("1.3.0"));
      };
      await fixture.controller.startAsync();

      fixture.controller.act("Restart");
      await Condition.waitAsync(() => fixture.failures.length === 1);
      await Condition.waitAsync(() => fixture.lock.releases === 1);

      Assert.areEqual("Failed", fixture.controller.status.kind);
      Assert.areEqual(0, fixture.record.deletes);
      Assert.areEqual(JSON.stringify(fixture.ready), JSON.stringify(fixture.record.kept));
    });
  }

  @TestMethod
  public checksOnceAtTheStartOrOnlyOnRequestAsTheSettingSays(): Promise<void> {
    return UpdateControllerFixture.runAsync(async fixture => {
      fixture.controller.follow("AtStart");
      const beforeStart = fixture.scheduled.length;
      await fixture.controller.startAsync();
      fixture.fire();
      await fixture.publishedAsync(2);
      const afterFirst = fixture.pending.length;
      fixture.controller.follow("Automatic");
      const automatic = fixture.pending.map(t => t.delay);
      fixture.controller.follow("Automatic");
      fixture.controller.follow("OnRequest");
      const onRequest = fixture.pending.length;
      fixture.controller.follow(42);

      Assert.areEqual(0, beforeStart);
      Assert.areEqual(0, afterFirst);
      Assert.areEqual(JSON.stringify([600_000]), JSON.stringify(automatic));
      Assert.areEqual(0, onRequest);
      Assert.areEqual(JSON.stringify([600_000]), JSON.stringify(fixture.pending.map(t => t.delay)));
      Assert.areEqual(3, fixture.scheduled.length);
    });
  }

  @TestMethod
  public checksAtOnceWhenTheDueTimeHasPassed(): Promise<void> {
    return UpdateControllerFixture.runAsync(async fixture => {
      fixture.controller.follow("OnRequest");
      await fixture.controller.startAsync();
      fixture.time += 60_000;

      fixture.controller.follow("AtStart");

      Assert.areEqual(JSON.stringify([0]), JSON.stringify(fixture.pending.map(t => t.delay)));
    });
  }

  @TestMethod
  public skipsAnAutomaticCheckWhileBusyAndArmsTheNext(): Promise<void> {
    return UpdateControllerFixture.runAsync(async fixture => {
      const check = Promise.withResolvers<string | null>();
      fixture.updater.check = () => check.promise;
      await fixture.controller.startAsync();
      fixture.controller.act("Check");

      fixture.fire();
      check.resolve(null);
      await fixture.publishedAsync(2);

      Assert.areEqual(1, fixture.updater.checks);
      Assert.areEqual(JSON.stringify([600_000]), JSON.stringify(fixture.pending.map(t => t.delay)));
    });
  }

  @TestMethod
  public async hashesAFileInBase64(): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-update-hash-");
    try {
      const file = join(folder, "Noldova Desktop Sample-linux-x64.AppImage");
      await writeFile(file, "Noldova Desktop Sample 1.3.0");

      Assert.areEqual(createHash("sha512").update("Noldova Desktop Sample 1.3.0").digest("base64"), await UpdateController.hashFileAsync(file));
      await Assert.throwsAsync(() => UpdateController.hashFileAsync(join(folder, "gone")), Error);
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }
}
