/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { RestoreState } from "../../../src/enums/restore-state.js";
import { RestoreRequest } from "../../../src/services/database/restore-request.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";

@TestClass
export class RestoreRequestTests {
  private static readonly BACKUP: string = "notes-daily-20261001T080000Z.sqlite";
  private static readonly OLDER: string = "notes-daily-20260930T080000Z.sqlite";

  @TestMethod
  @TestData(RestoreState.Moving)
  @TestData(RestoreState.Placing)
  @TestData(RestoreState.Returning)
  public async leavesARestoreThatIsUnderWayAsItIs(state: RestoreState): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const database = path.join(folder.path, "notes.sqlite");
    await new RestoreRequest(RestoreRequestTests.OLDER, "20261002T080000Z", state, "7 4096 1").writeAsync(database);
    const calls: string[] = [];

    await RestoreRequestTests.askAsync(database, calls);

    Assert.areEqual("confirm,accept", calls.join());
    Assert.areEqual(`${RestoreRequestTests.OLDER} 20261002T080000Z ${state}`, await RestoreRequestTests.describeAsync(database));
  }

  @TestMethod
  @TestData(null)
  @TestData("unreadable")
  @TestData("notes-daily-20260930T080000Z.sqlite\n20261002T080000Z\nAsked\n")
  @TestData("notes-daily-20260930T080000Z.sqlite\n20261002T080000Z\nDone\n")
  public async takesThePlaceOfARequestThatHasNothingToFinish(earlier: string | null): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const database = path.join(folder.path, "notes.sqlite");
    if (!Object.isNull(earlier))
      await writeFile(`${database}-restore`, earlier);
    const calls: string[] = [];

    await RestoreRequestTests.askAsync(database, calls);

    Assert.areEqual("protect,confirm,accept", calls.join());
    Assert.areEqual(`${RestoreRequestTests.BACKUP} 20261003T080000Z Asked`, await RestoreRequestTests.describeAsync(database));
    Assert.areEqual("notes.sqlite-restore", (await readdir(folder.path)).join());
  }

  @TestMethod
  @TestData(null)
  @TestData("notes-daily-20260930T080000Z.sqlite\n20261002T080000Z\nAsked\n")
  public async publishesNothingThatIsNotConfirmed(earlier: string | null): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const database = path.join(folder.path, "notes.sqlite");
    if (!Object.isNull(earlier))
      await writeFile(`${database}-restore`, earlier);
    const calls: string[] = [];
    const refuse = (): void => {
      throw new Error("Something runs.");
    };

    const error = await Assert.throwsAsync(
      () => new RestoreRequest(RestoreRequestTests.BACKUP, "20261003T080000Z")
        .askAsync(database, () => Promise.resolve(), refuse, () => calls.push("accept")), Error);

    Assert.areEqual("Something runs.", error.message);
    Assert.areEqual(String.empty, calls.join());
    Assert.areEqual(Object.isNull(earlier) ? String.empty : "notes.sqlite-restore", (await readdir(folder.path)).join());
    Assert.areEqual(earlier, Object.isNull(earlier) ? null : await readFile(`${database}-restore`, "utf8"));
  }

  @TestMethod
  public async publishesNothingWhenTheBackupCannotBeProtected(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const database = path.join(folder.path, "notes.sqlite");
    const calls: string[] = [];

    await Assert.throwsAsync(() => new RestoreRequest(RestoreRequestTests.BACKUP, "20261003T080000Z")
      .askAsync(database, () => Promise.reject(new Error("The drive refused.")), () => calls.push("confirm"), () => calls.push("accept")), Error);

    Assert.areEqual(String.empty, calls.join());
    Assert.areEqual(String.empty, (await readdir(folder.path)).join());
  }

  @TestMethod
  public async failsWhenItCannotTellWhetherARestoreIsUnderWay(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const database = path.join(folder.path, "notes.sqlite");
    await mkdir(`${database}-restore`);
    const calls: string[] = [];

    await Assert.throwsAsync(() => RestoreRequestTests.askAsync(database, calls), Error);

    Assert.areEqual(String.empty, calls.join());
  }

  private static askAsync(database: string, calls: string[]): Promise<void> {
    return new RestoreRequest(RestoreRequestTests.BACKUP, "20261003T080000Z").askAsync(database, () => {
      calls.push("protect");
      return Promise.resolve();
    }, () => calls.push("confirm"), () => calls.push("accept"));
  }

  private static async describeAsync(database: string): Promise<string> {
    const request = await RestoreRequest.readAsync(database);
    return `${String(request?.backup)} ${String(request?.stamp)} ${String(request?.state)}`;
  }
}
