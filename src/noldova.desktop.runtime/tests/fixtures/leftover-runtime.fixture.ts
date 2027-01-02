/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { userInfo } from "node:os";
import path from "node:path";
import { mock } from "node:test";

import "@noldova/context.core";
import { List } from "@noldova/context.collections";
import { ProcessIdentity, ProcessTree } from "@noldova/context.processes";
import { UpdateProcess } from "@noldova/desktop.protocol";
import { DataDirectory, OwnershipLock } from "@noldova/desktop.runtime";

import type { ILeftoverRuntimeParts } from "../../src/interfaces/i-leftover-runtime-parts.js";
import { OwnershipRecord } from "../../src/models/ownership-record.js";
import { LeftoverRuntimeEnder } from "../../src/services/client/leftover-runtime-ender.js";
import { FilePlace } from "../../src/services/files/file-place.js";
import { OwnershipRecordFile } from "../../src/services/ownership/ownership-record-file.js";
import { TemporaryFolderFixture } from "../../src/testing/models/temporary-folder-fixture.js";
import { OwnershipRecordFixture } from "./ownership-record.fixture.js";

export class LeftoverRuntimeFixture implements AsyncDisposable {
  public static readonly PROCESS_ID: number = 2_147_483_644;
  public static readonly PROGRAM: string = "/opt/app";
  private static readonly USER: number = userInfo().uid;

  private readonly folder: TemporaryFolderFixture;
  private readonly reading: { readonly mock: { restore(): void } };
  private readonly ending: { readonly mock: { restore(): void } };

  public readonly directory: DataDirectory;
  public readonly lock: OwnershipLock;
  public readonly records: OwnershipRecordFile;
  public readonly logs: string[] = [];
  public readonly ended: string[] = [];
  public identity: ProcessIdentity | undefined = new ProcessIdentity(LeftoverRuntimeFixture.PROCESS_ID, 1_000);
  public stamp: UpdateProcess | undefined = new UpdateProcess(LeftoverRuntimeFixture.PROCESS_ID, 1_000, 1_010, "runtime");
  public program: string | null = LeftoverRuntimeFixture.PROGRAM;
  public isOwn: boolean = true;
  public isPrivate: () => Promise<boolean> = () => Promise.resolve(true);
  public keepsMark: () => Promise<boolean> = () => Promise.resolve(true);
  public endsAny: boolean = true;
  public readText: (() => Promise<string | null>) | null = null;
  public read: (() => Promise<OwnershipRecord | null>) | null = null;

  private constructor(folder: TemporaryFolderFixture) {
    this.folder = folder;
    this.directory = new DataDirectory(path.join(folder.path, "data"));
    this.lock = OwnershipLock.acquire(this.directory);
    this.records = new OwnershipRecordFile(this.directory.root, LeftoverRuntimeFixture.USER);
    this.reading = mock.method(ProcessIdentity, "readAsync", () => Promise.resolve(this.identity));
    this.ending = mock.method(ProcessTree, "endAsync", (identity: ProcessIdentity) => {
      this.ended.push(String(identity.processId));
      return Promise.resolve(new List<ProcessIdentity>(this.endsAny ? [identity] : []));
    });
  }

  public static async createAsync(): Promise<LeftoverRuntimeFixture> {
    const fixture = new LeftoverRuntimeFixture(await TemporaryFolderFixture.createAsync());
    await fixture.recordAsync();
    return fixture;
  }

  public createEnder(platform: string = "linux"): LeftoverRuntimeEnder {
    const parts: ILeftoverRuntimeParts = {
      presence: { stampAsync: () => Promise.resolve(Object.isUndefined(this.stamp) ? [] : [this.stamp]) },
      executables: { readAsync: () => Promise.resolve(this.program), isSame: (t, u) => t === u },
      owners: { isOwnAsync: () => Promise.resolve(this.isOwn) },
      folder: { readPrivatePlaceAsync: async () => await this.isPrivate() ? await FilePlace.readAsync(this.directory.root) : null, keepsMarkAsync: () => this.keepsMark() },
      records: { readAsync: () => this.read?.() ?? this.records.readAsync(), readTextAsync: () => this.readText?.() ?? this.records.readTextAsync() }
    };
    return new LeftoverRuntimeEnder(this.directory, platform, LeftoverRuntimeFixture.PROGRAM, t => this.logs.push(t), parts);
  }

  public async recordAsync(generation: string = "first", folder?: string, lock?: string, user: number = LeftoverRuntimeFixture.USER): Promise<void> {
    await OwnershipRecordFixture.writeAsync(this.directory.root, new OwnershipRecord(new UpdateProcess(LeftoverRuntimeFixture.PROCESS_ID, 1_000, 1_010, "runtime"), user, LeftoverRuntimeFixture.PROGRAM,
      folder ?? await FilePlace.readAsync(this.directory.root), lock ?? await FilePlace.readAsync(this.directory.ownershipDatabase), generation));
  }

  public forgetAsync(): Promise<void> {
    return OwnershipRecordFixture.emptyAsync(this.directory.root);
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    this.reading.mock.restore();
    this.ending.mock.restore();
    this.lock.release();
    await this.folder[Symbol.asyncDispose]();
  }
}
