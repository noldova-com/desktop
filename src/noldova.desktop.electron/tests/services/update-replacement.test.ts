/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { rm } from "node:fs/promises";
import { dirname } from "node:path";

import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { UpdateFeedUnreachableException, UpdateNoLongerOfferedException, UpdateUnderWayException } from "@noldova/desktop.electron";

import { Condition } from "../fixtures/condition.fixture.js";
import { FailingFileCallFixture } from "../fixtures/failing-file-call.fixture.js";
import { FakeAppUpdater } from "../fixtures/fake-app-updater.fixture.js";
import { UpdateReplacementFixture } from "../fixtures/update-replacement.fixture.js";

@TestClass
export class UpdateReplacementTests {
  @TestMethod
  public downloadsEachNewerVersionBesideTheReadyOneWhichStaysInstallableUntilTheNewerOneTakesItsPlace(): Promise<void> {
    return UpdateReplacementFixture.runAsync(async fixture => {
      const during: string[] = [];
      const offers = [["1.4.0", "1.3.0"], ["1.5.0", "1.4.0"]] as const;
      for (const [index, [offered, ready]] of offers.entries()) {
        fixture.offered = offered;
        fixture.waitForDownload = async () => {
          fixture.app.listener?.(FakeAppUpdater.progress(42));
          fixture.app.listener?.(FakeAppUpdater.progress(42.5));
          during.push(fixture.shown, await fixture.listPackagesAsync(), String(fixture.record.kept?.["version"]), String(fixture.controller.act("Check")));
          Assert.areEqual(ready, fixture.controller.status.version);
        };

        fixture.checkByItself();
        await fixture.endedAsync(index + 1);

        during.push(fixture.shown, await fixture.listPackagesAsync());
        Assert.areEqual(JSON.stringify(fixture.describe(offered)), JSON.stringify(fixture.record.kept));
      }

      Assert.areEqual(JSON.stringify([
        "Ready 1.3.0 Downloading 1.4.0 42", "pending/temporary ready/1.3.0", "1.3.0", "false", "Ready 1.4.0", "pending/1.4.0",
        "Ready 1.4.0 Downloading 1.5.0 42", "pending/temporary ready/1.4.0", "1.4.0", "false", "Ready 1.5.0", "pending/1.5.0"
      ]), JSON.stringify(during));
      Assert.areEqual(JSON.stringify(["1.4.0", "1.5.0"]), JSON.stringify(fixture.posts));
      Assert.isTrue(fixture.published.every(t => t.kind === "Ready"));
      Assert.areEqual(1, fixture.published.filter(t => t.next?.version === "1.4.0" && t.next.progress === 42).length);
      Assert.areEqual(0, fixture.lines.length);
    });
  }

  @TestMethod
  public asksTheFeedWhenThePersonAsksAndKeepsTheReadyVersionWhenNothingNewerIsOffered(): Promise<void> {
    return UpdateReplacementFixture.runAsync(async fixture => {
      const shown: string[] = [];
      for (const [index, offered] of ["1.3.0", "1.2.9", null].entries()) {
        fixture.offered = offered;
        fixture.time += 1_000;
        fixture.check();
        shown.push(fixture.shown);
        await fixture.endedAsync(index + 1);
        shown.push(fixture.shown);
        Assert.areEqual(fixture.time, fixture.controller.status.checkedAt);
      }

      Assert.areEqual(JSON.stringify(["Ready 1.3.0 Checking", "Ready 1.3.0", "Ready 1.3.0 Checking", "Ready 1.3.0", "Ready 1.3.0 Checking", "Ready 1.3.0"]), JSON.stringify(shown));
      Assert.areEqual(3, fixture.checks);
      Assert.areEqual(0, fixture.downloads);
      Assert.areEqual("pending/1.3.0", await fixture.listPackagesAsync());
      Assert.areEqual(0, fixture.posts.length);
    });
  }

  @TestMethod
  public async keepsTheReadyVersionWhenTheNewerOneFailsAndShowsTheReasonOnlyForACheckThePersonAskedFor(): Promise<void> {
    const cases: readonly (readonly [(fixture: UpdateReplacementFixture) => void, string, number])[] = [
      [t => t.feedFailure = new UpdateFeedUnreachableException(), "Noldova Desktop Sample couldn't reach its update feed.", 0],
      [t => t.waitForDownload = () => Promise.reject(new Error("socket hang up")), "The download was interrupted.", 2],
      [t => t.signatureFailure = "it is not signed", "The update isn't signed by the publisher.", 2],
      [t => t.size = Number.MAX_SAFE_INTEGER, "The newer version needs more disk space.", 0]
    ];
    for (const [arrange, reason, downloads] of cases)
      await UpdateReplacementFixture.runAsync(async fixture => {
        fixture.offered = "1.4.0";
        arrange(fixture);

        fixture.checkByItself();
        await fixture.endedAsync();
        const automatic = fixture.shown;
        const logged = fixture.lines.some(t => t.startsWith(`The update failed: ${reason}`));
        fixture.check();
        await fixture.endedAsync(2);
        const requested = fixture.shown;
        const isStarted = fixture.controller.act("Restart");
        await fixture.endedAsync(3);

        Assert.areEqual("Ready 1.3.0", automatic);
        Assert.isTrue(logged, fixture.lines.join("\n"));
        Assert.isTrue(requested.startsWith(`Ready 1.3.0 Checking for a newer update failed. ${reason}`), requested);
        Assert.areEqual(downloads, fixture.downloads);
        Assert.isTrue(isStarted);
        Assert.areEqual("1.3.0", fixture.restarts[0]?.version);
        Assert.isTrue(/^(pending|ready)\/1\.3\.0$/.test(await fixture.listPackagesAsync()), await fixture.listPackagesAsync());
        Assert.areEqual(0, fixture.posts.length);
      });
  }

  @TestMethod
  public downloadsTheNewerVersionOfAFeedThatNamesNoSize(): Promise<void> {
    return UpdateReplacementFixture.runAsync(async fixture => {
      fixture.offered = "1.4.0";
      fixture.size = null;

      fixture.check();
      await fixture.endedAsync();

      Assert.areEqual("Ready 1.4.0", fixture.shown);
      Assert.areEqual("pending/1.4.0", await fixture.listPackagesAsync());
    });
  }

  @TestMethod
  public installsTheReadyVersionAndEndsTheDownloadWhenThePersonRestartsDuringIt(): Promise<void> {
    return UpdateReplacementFixture.runAsync(async fixture => {
      fixture.offered = "1.4.0";
      fixture.waitForDownload = cancellation => new Promise((_, reject) => cancellation.once("cancel", () => reject(new Error("cancelled"))));
      fixture.check();
      await Condition.waitAsync(() => fixture.downloads === 1);
      let installed = "";
      fixture.restart = async record => {
        installed = `${record.version} ${String(record.file === fixture.updater.formatHeldPath("1.3.0"))} ${await fixture.listPackagesAsync()} ${String(fixture.controller.act("Check"))}`;
        fixture.checkByItself();
      };

      const isStarted = fixture.controller.act("Restart");
      await Condition.waitAsync(() => fixture.restarts.length === 1 && fixture.controller.act("Restart"));

      Assert.isTrue(isStarted);
      Assert.areEqual("1.3.0 true ready/1.3.0 false", installed);
      Assert.areEqual("Ready 1.3.0", fixture.shown);
      Assert.areEqual(1, fixture.checks);
      Assert.areEqual(0, fixture.failures.length);
      Assert.areEqual(fixture.updater.downloadedFile, null);
    });
  }

  @TestMethod
  public async startsNoDownloadOnceThePersonRestartsWhileTheFeedIsAskedOrTheReadyPackageMoves(): Promise<void> {
    await UpdateReplacementFixture.runAsync(async fixture => {
      const feed = Promise.withResolvers<void>();
      const restart = Promise.withResolvers<void>();
      fixture.offered = "1.4.0";
      fixture.waitForCheck = () => feed.promise;
      fixture.restart = () => restart.promise;
      fixture.check();
      await Condition.waitAsync(() => fixture.checks === 1);

      fixture.controller.act("Restart");
      await Condition.waitAsync(() => fixture.restarts.length === 1);
      feed.resolve();
      await Condition.waitAsync(() => fixture.shown === "Ready 1.3.0");
      const releases = fixture.lock.releases;
      restart.resolve();
      await fixture.endedAsync();

      Assert.areEqual(0, releases);
      Assert.areEqual(0, fixture.downloads);
    });
    await UpdateReplacementFixture.runAsync(async fixture => {
      fixture.offered = "1.4.0";
      fixture.onceReplacing(() => fixture.controller.act("Restart"));

      fixture.check();
      await Condition.waitAsync(() => fixture.restarts.length === 1);

      Assert.areEqual(fixture.updater.formatHeldPath("1.3.0"), fixture.restarts[0]?.file);
      Assert.areEqual(0, fixture.downloads);
    });
  }

  @TestMethod
  public async keepsTheReadyVersionOnTheDiskWhenTheAppEndsDuringTheReplacement(): Promise<void> {
    for (const isFinished of [true, false])
      await UpdateReplacementFixture.runAsync(async fixture => {
        const download = Promise.withResolvers<void>();
        fixture.offered = "1.4.0";
        fixture.waitForDownload = () => download.promise;
        fixture.check();
        await Condition.waitAsync(() => fixture.downloads === 1);

        fixture.controller.stop();
        if (isFinished)
          download.resolve();
        else
          download.reject(new Error("cancelled"));
        await fixture.endedAsync();

        Assert.areEqual(isFinished ? "pending/1.4.0 ready/1.3.0" : "ready/1.3.0", await fixture.listPackagesAsync());
        Assert.areEqual(JSON.stringify(fixture.describe("1.3.0")), JSON.stringify(fixture.record.kept));
        Assert.areEqual(0, fixture.posts.length);
      });
    await UpdateReplacementFixture.runAsync(async fixture => {
      fixture.offered = "1.4.0";
      fixture.onceReplacing(() => fixture.controller.stop());

      fixture.check();
      await fixture.endedAsync();

      Assert.areEqual(0, fixture.downloads);
      Assert.areEqual("ready/1.3.0", await fixture.listPackagesAsync());
    });
  }

  @TestMethod
  public findsTheReadyPackageWhereTheReplacementLeftItAtTheNextStart(): Promise<void> {
    return UpdateReplacementFixture.runAsync(async fixture => {
      const held = fixture.updater.formatHeldPath("1.3.0");
      await fixture.writePackageAsync(held, "1.3.0");
      await fixture.writePackageAsync(fixture.updater.formatPackagePath("1.4.0"), "1.4.0");
      fixture.record.kept = fixture.describe("1.3.0");
      fixture.offered = "1.4.0";

      await fixture.controller.startAsync();
      const started = fixture.shown;
      fixture.checkByItself();
      await fixture.endedAsync();

      Assert.areEqual("Ready 1.3.0", started);
      Assert.areEqual("Ready 1.4.0", fixture.shown);
      Assert.areEqual("pending/1.4.0", await fixture.listPackagesAsync());
      Assert.areEqual(0, fixture.record.deletes);
    }, null);
  }

  @TestMethod
  public removesTheReadyPackageOnceTheAppIsAsNewOrNewer(): Promise<void> {
    return UpdateReplacementFixture.runAsync(async fixture => {
      const packages: string[] = [];
      for (const version of ["1.1.0", "1.2.0"]) {
        const file = fixture.updater.formatPackagePath(version);
        await fixture.writePackageAsync(file, version);
        await fixture.writePackageAsync(fixture.updater.formatHeldPath(version), version);
        fixture.record.kept = fixture.describe(version);
        await fixture.controller.startAsync();
        packages.push(await fixture.listPackagesAsync());
      }

      Assert.areEqual("|", packages.join("|"));
      Assert.areEqual("UpToDate", fixture.shown);
      Assert.isFalse(fixture.controller.act("Restart"));
      Assert.areEqual(2, fixture.record.deletes);
      Assert.areEqual(0, fixture.posts.length);
    }, null);
  }

  @TestMethod
  public removesAPackageNoRecordNeedsAnyLonger(): Promise<void> {
    return UpdateReplacementFixture.runAsync(async fixture => {
      await fixture.writePackageAsync(fixture.updater.formatHeldPath("1.2.0"), "1.2.0");
      await fixture.controller.startAsync();

      fixture.checkByItself();
      await fixture.endedAsync();

      Assert.areEqual("UpToDate", fixture.shown);
      Assert.areEqual("", await fixture.listPackagesAsync());
    }, null);
  }

  @TestMethod
  public keepsTheOlderPackageWhileTheNewerOneIsNotRecordedAndInstallsTheNewer(): Promise<void> {
    return UpdateReplacementFixture.runAsync(async fixture => {
      fixture.offered = "1.4.0";
      fixture.record.writeFailure = new Error("EACCES");

      fixture.check();
      await fixture.endedAsync();
      const packages = await fixture.listPackagesAsync();
      fixture.check();
      await fixture.endedAsync(2);
      fixture.controller.act("Restart");
      await fixture.endedAsync(3);

      Assert.areEqual("pending/1.4.0 ready/1.3.0", packages);
      Assert.areEqual(packages, await fixture.listPackagesAsync());
      Assert.areEqual("Ready 1.4.0", fixture.shown);
      Assert.areEqual("1.4.0", fixture.restarts[0]?.version);
      Assert.areEqual(1, fixture.downloads);
    });
  }

  @TestMethod
  public downloadsAgainWhenTheReadyPackageIsGone(): Promise<void> {
    return UpdateReplacementFixture.runAsync(async fixture => {
      fixture.offered = "1.3.0";
      await rm(fixture.updater.formatPackagePath("1.3.0"));

      fixture.checkByItself();
      await fixture.endedAsync();

      Assert.areEqual("Ready 1.3.0", fixture.shown);
      Assert.areEqual(1, fixture.downloads);
      Assert.areEqual("pending/1.3.0", await fixture.listPackagesAsync());
      Assert.areEqual("The ready update's record was removed, since the downloaded file has changed or is gone.", fixture.lines[0]);
    });
  }

  @TestMethod
  public downloadsAgainWhenTheReadyPackageThatWaitsBesideTheDownloadIsGone(): Promise<void> {
    return UpdateReplacementFixture.runAsync(async fixture => {
      fixture.offered = "1.4.0";
      fixture.waitForDownload = () => Promise.reject(new Error("net::ERR_CONNECTION_RESET"));
      fixture.checkByItself();
      await fixture.endedAsync();
      const packages = await fixture.listPackagesAsync();
      await rm(dirname(fixture.updater.formatHeldPath("1.3.0")), { recursive: true });
      fixture.waitForDownload = () => Promise.resolve();

      fixture.checkByItself();
      await fixture.endedAsync(2);

      Assert.areEqual("ready/1.3.0", packages);
      Assert.areEqual("Ready 1.4.0", fixture.shown);
      Assert.areEqual("pending/1.4.0", await fixture.listPackagesAsync());
      Assert.areEqual(2, fixture.downloads);
    });
  }

  @TestMethod
  @TestData(true, 1)
  @TestData(false, 2)
  public holdsTheLockWhileItRestartsThoughACheckIsLettingGoOfIt(isDownloading: boolean, releases: number): Promise<void> {
    return UpdateReplacementFixture.runAsync(async fixture => {
      const released = Promise.withResolvers<void>();
      const states: boolean[] = [];
      let isHeld = false;
      fixture.lock.acquire = async () => {
        isHeld = true;
        await new Promise(resolve => setImmediate(resolve));
        return true;
      };
      fixture.lock.release = async () => {
        await released.promise;
        isHeld = false;
      };
      fixture.restart = async () => {
        released.resolve();
        await released.promise;
        states.push(isHeld);
      };
      if (isDownloading) {
        fixture.offered = "1.4.0";
        fixture.waitForDownload = t => new Promise((_, reject) => t.once("cancel", () => reject(new Error("cancelled"))));
      }
      fixture.check();
      await Condition.waitAsync(() => isDownloading ? fixture.downloads === 1 : fixture.lock.releases === 1);

      fixture.controller.act("Restart");
      if (!isDownloading)
        released.resolve();
      await Condition.waitAsync(() => states.length === 1);
      await fixture.endedAsync(releases);

      Assert.areEqual("true", states.join(","));
      Assert.areEqual("1.3.0", fixture.restarts.map(t => t.version).join(","));
    });
  }

  @TestMethod
  public downloadsNothingWhenTheReadyPackageCannotMoveAndLogsDownloadsItCannotRemove(): Promise<void> {
    return UpdateReplacementFixture.runAsync(async fixture => {
      const file = fixture.updater.formatPackagePath("1.3.0");
      fixture.offered = "1.4.0";
      {
        using _rename = new FailingFileCallFixture("rename", file, "EBUSY");
        fixture.check();
        await fixture.endedAsync();
      }
      const failed = [fixture.shown, await fixture.listPackagesAsync(), String(fixture.downloads)];
      {
        using _rm = new FailingFileCallFixture("rm", dirname(file), "EBUSY");
        await fixture.updater.holdAsync("1.3.0", file);
      }
      const lines = fixture.lines.length;
      {
        using _rm = new FailingFileCallFixture("rm", fixture.updater.formatHeldPath("1.3.0"), "EPERM");
        await fixture.updater.dropPackageAsync("1.3.0");
      }

      Assert.areEqual(JSON.stringify(["Ready 1.3.0 Checking for a newer update failed. The update stopped on an unexpected error.", "pending/1.3.0", "0"]), JSON.stringify(failed));
      Assert.areEqual("ready/1.3.0", await fixture.listPackagesAsync());
      Assert.isTrue(fixture.lines.some(t => t.includes("EBUSY: operation failed, rm")), fixture.lines.join("\n"));
      Assert.areEqual(lines + 1, fixture.lines.length);
    });
  }

  @TestMethod
  public installsWhatAnotherMainProcessMadeReadyMeanwhile(): Promise<void> {
    return UpdateReplacementFixture.runAsync(async fixture => {
      await fixture.writePackageAsync(fixture.updater.formatPackagePath("1.4.0"), "1.4.0");
      fixture.record.kept = fixture.describe("1.4.0");

      fixture.controller.act("Restart");
      await fixture.endedAsync();

      Assert.areEqual("1.4.0", fixture.restarts[0]?.version);
      Assert.areEqual("Ready 1.4.0", fixture.shown);
    });
  }

  @TestMethod
  public offersTheNewerVersionAnotherMainProcessMadeReadyWhenTheOlderOneNoLongerInstalls(): Promise<void> {
    return UpdateReplacementFixture.runAsync(async fixture => {
      fixture.restart = async () => {
        await fixture.writePackageAsync(fixture.updater.formatPackagePath("1.4.0"), "1.4.0");
        fixture.record.kept = fixture.describe("1.4.0");
        throw new UpdateNoLongerOfferedException("1.3.0");
      };

      fixture.controller.act("Restart");
      await fixture.endedAsync();

      Assert.areEqual("Ready 1.4.0 The update feed no longer offers version 1.3.0.", fixture.shown);
      Assert.areEqual(0, fixture.record.deletes);
    });
  }

  @TestMethod
  public keepsTheReadyVersionWhileAnotherMainProcessChecks(): Promise<void> {
    return UpdateReplacementFixture.runAsync(async fixture => {
      fixture.lock.acquire = () => Promise.resolve(false);

      fixture.checkByItself();
      await Condition.waitAsync(() => fixture.shown === "Ready 1.3.0");
      fixture.check();
      await Condition.waitAsync(() => fixture.shown === "Ready 1.3.0 Another Noldova Desktop Sample is checking for updates.");
      fixture.controller.act("Restart");
      await Condition.waitAsync(() => fixture.restarts.length === 1);

      Assert.areEqual(0, fixture.checks);
      Assert.areEqual(0, fixture.lock.releases);
      Assert.areEqual("Ready 1.3.0", fixture.shown);
    });
  }

  @TestMethod
  public restartsAlsoWhenTheLockCannotBeTakenAndKeepsAFailedRestartsReasonThroughAnAutomaticCheck(): Promise<void> {
    return UpdateReplacementFixture.runAsync(async fixture => {
      fixture.lock.acquire = () => Promise.reject(new Error("EACCES"));
      fixture.restart = () => Promise.reject(new UpdateUnderWayException());
      fixture.controller.act("Restart");
      await Condition.waitAsync(() => fixture.failures.length === 1);
      const failed = fixture.shown;
      fixture.lock.acquire = () => Promise.resolve(true);

      fixture.checkByItself();
      await fixture.endedAsync();
      const automatic = fixture.shown;
      fixture.check();
      await fixture.endedAsync(2);

      Assert.areEqual("Ready 1.3.0 Another update of Noldova Desktop Sample is under way.", failed);
      Assert.areEqual(failed, automatic);
      Assert.areEqual("Ready 1.3.0", fixture.shown);
      Assert.areEqual("Restart to update went on without the update check's lock: Error: EACCES", fixture.lines[0]);
    });
  }

  @TestMethod
  public recordsTheNewerVersionLastWhenItTakesThePlaceOfOneWhoseNotificationIsStillBeingPosted(): Promise<void> {
    return UpdateReplacementFixture.runAsync(async fixture => {
      const first = Promise.withResolvers<boolean>();
      await fixture.writePackageAsync(fixture.updater.formatPackagePath("1.3.0"), "1.3.0");
      fixture.record.kept = fixture.describe("1.3.0", undefined, false);
      await fixture.controller.startAsync();
      fixture.offered = "1.4.0";
      fixture.post = () => first.promise;
      const posting = fixture.controller.notifyAsync();
      await Condition.waitAsync(() => fixture.posts.length === 1);

      fixture.checkByItself();
      await fixture.endedAsync();
      fixture.post = () => Promise.resolve(true);
      first.resolve(true);
      await posting;

      Assert.areEqual(JSON.stringify(["1.3.0", "1.4.0"]), JSON.stringify(fixture.posts));
      Assert.areEqual(JSON.stringify(fixture.describe("1.4.0")), JSON.stringify(fixture.record.kept));
      Assert.isFalse(fixture.record.writes.some(t => t["version"] === "1.3.0"));
    }, null);
  }

  @TestMethod
  public namesTheNewestVersionToMoveToApplicationsFor(): Promise<void> {
    return UpdateReplacementFixture.runAsync(async fixture => {
      const shown: string[] = [];
      for (const [index, offered] of ["1.4.0", "1.3.0", "1.2.9", null].entries()) {
        fixture.offered = offered;
        fixture.check();
        await fixture.endedAsync(index + 1);
        shown.push(fixture.shown);
      }

      Assert.areEqual(JSON.stringify(["Available 1.4.0", "Available 1.3.0", "Available 1.3.0", "Available 1.3.0"]), JSON.stringify(shown));
      Assert.areEqual(0, fixture.downloads);
    }, "1.3.0", true);
  }
}
