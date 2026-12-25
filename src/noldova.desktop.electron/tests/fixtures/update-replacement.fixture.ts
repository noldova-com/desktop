/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createHash } from "node:crypto";
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

import type { CancellationToken, UpdateInfo } from "electron-updater";

import type { JsonObject } from "@noldova/context.json";
import { Assert } from "@noldova/context.testing";
import { FeedSource, FeedUpdater, type IFeedResponse, UpdateController, type UpdateReadyRecord, UpdateStateKind, type UpdateStatus } from "@noldova/desktop.electron";
import { FolderCreation } from "@noldova/desktop.runtime";

import { Condition } from "./condition.fixture.js";
import { FakeAppUpdater } from "./fake-app-updater.fixture.js";
import { FakeDeviceFileStore } from "./fake-device-file-store.fixture.js";
import { FakeUpdateCheckLock } from "./fake-update-check-lock.fixture.js";

export class UpdateReplacementFixture {
  private static readonly CURRENT: string = "1.2.0";
  private static readonly SOURCE: FeedSource = new FeedSource("http://127.0.0.1:8080/", "latest-linux-x64.yml", "Noldova Desktop Sample-linux-x64.AppImage",
    (): Promise<IFeedResponse> => Promise.reject(new Error("offline")), undefined, t => `Noldova Desktop Sample-${t}-linux-x64.AppImage`);

  public readonly app: FakeAppUpdater = new FakeAppUpdater();
  public readonly updater: FeedUpdater;
  public readonly record: FakeDeviceFileStore = new FakeDeviceFileStore();
  public readonly lock: FakeUpdateCheckLock = new FakeUpdateCheckLock();
  public readonly published: UpdateStatus[] = [];
  public readonly posts: string[] = [];
  public readonly lines: string[] = [];
  public readonly restarts: UpdateReadyRecord[] = [];
  public readonly failures: string[] = [];
  public readonly controller: UpdateController;
  public offered: string | null = null;
  public size: number | null = 28;
  public time: number = 1_000;
  public downloads: number = 0;
  public checks: number = 0;
  public refusal: string | null = null;
  public signatureFailure: string | null = null;
  public feedFailure: Error | null = null;
  public waitForDownload: (cancellation: CancellationToken) => Promise<void> = () => Promise.resolve();
  public waitForCheck: () => Promise<void> = () => Promise.resolve();
  public post: () => Promise<boolean> = () => Promise.resolve(true);
  public restart: (record: UpdateReadyRecord) => Promise<void> = () => Promise.resolve();
  private readonly folder: string;
  private due: (() => void) | undefined;
  private onReplacement: (() => void) | undefined;

  private constructor(folder: string, mustMove: boolean) {
    this.folder = folder;
    this.due = undefined;
    this.onReplacement = undefined;
    this.updater = new FeedUpdater(this.app, UpdateReplacementFixture.SOURCE, join(folder, "installations", "0123456789abcdef"), join(folder, "cache"), "noldova-desktop",
      () => Promise.resolve(this.signatureFailure), t => this.lines.push(t));
    this.app.check = () => this.checkAsync();
    this.app.download = t => this.downloadAsync(t);
    this.controller = new UpdateController(this.updater, this.record, this.lock, UpdateReplacementFixture.CURRENT, mustMove, () => this.refusal, t => this.publish(t), t => {
      this.posts.push(t);
      return this.post();
    }, t => this.lines.push(t), () => this.time, (_delay, run) => {
      this.due = run;
      return () => undefined;
    }, t => {
      this.restarts.push(t);
      return this.restart(t);
    }, t => this.failures.push(t));
  }

  public static async runAsync(run: (fixture: UpdateReplacementFixture) => Promise<void>, ready: string | null = "1.3.0", mustMove: boolean = false): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-update-replacement-");
    try {
      const fixture = new UpdateReplacementFixture(folder, mustMove);
      if (!Object.isNull(ready)) {
        await fixture.writePackageAsync(fixture.updater.formatPackagePath(ready), ready);
        fixture.record.kept = fixture.describe(ready);
        await fixture.controller.startAsync();
      }
      await run(fixture);
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  public static content(version: string): string {
    return `Noldova Desktop Sample ${version}`;
  }

  public get shown(): string {
    const { kind, version, reason, next } = this.controller.status;
    return [kind, version, reason, next?.kind, next?.version, next?.progress].filter(t => !Object.isUndefined(t) && !Object.isNull(t)).join(" ");
  }

  public describe(version: string, file: string = this.updater.formatPackagePath(version), isNotified: boolean = true): JsonObject {
    return { version, file, sha512: createHash("sha512").update(UpdateReplacementFixture.content(version)).digest("base64"), notified: isNotified, signature: null };
  }

  public async writePackageAsync(file: string, version: string): Promise<void> {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, UpdateReplacementFixture.content(version));
  }

  public async listPackagesAsync(): Promise<string> {
    const entries = await readdir(join(this.folder, "cache"), { recursive: true, withFileTypes: true });
    return entries.filter(t => t.isFile()).map(t => `${basename(t.parentPath)}/${t.name.replace(/^Noldova Desktop Sample-|-linux-x64\.AppImage$/g, "")}`).sort().join(" ");
  }

  public check(): void {
    Assert.isTrue(this.controller.act("Check"));
  }

  public checkByItself(): void {
    const due = this.due;
    Assert.isDefined(due);
    due();
  }

  public onceReplacing(run: () => void): void {
    this.onReplacement = run;
  }

  public async endedAsync(checks: number = 1): Promise<void> {
    await Condition.waitAsync(() => this.lock.releases === checks);
  }

  private publish(status: UpdateStatus): void {
    this.published.push(status);
    const run = this.onReplacement;
    if (status.next?.kind !== UpdateStateKind.Downloading || Object.isUndefined(run))
      return;
    this.onReplacement = undefined;
    queueMicrotask(run);
  }

  private async checkAsync(): Promise<{ readonly isUpdateAvailable: boolean; readonly updateInfo: UpdateInfo }> {
    this.checks++;
    await this.waitForCheck();
    if (!Object.isNull(this.feedFailure))
      throw this.feedFailure;
    const version = this.offered ?? UpdateReplacementFixture.CURRENT;
    const file = { url: UpdateReplacementFixture.SOURCE.formatReleasedFile(version), sha512: "c2hh", ...Object.isNull(this.size) ? {} : { size: this.size } };
    return { isUpdateAvailable: !Object.isNull(this.offered), updateInfo: { ...FakeAppUpdater.info(version), files: [file] } };
  }

  private async downloadAsync(cancellation: CancellationToken): Promise<string[]> {
    const version = String(this.offered);
    const file = this.updater.formatPackagePath(version);
    await rm(dirname(file), { recursive: true, force: true });
    await this.writePackageAsync(join(dirname(file), "temporary"), version);
    this.downloads++;
    try {
      await this.waitForDownload(cancellation);
    }
    catch (error) {
      await rm(dirname(file), { recursive: true, force: true });
      throw error;
    }
    await rm(join(dirname(file), "temporary"));
    await this.writePackageAsync(file, version);
    return [file];
  }
}
