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
import { DatabaseSet } from "../../../src/models/database-set.js";
import { FoundSet } from "../../../src/models/found-set.js";
import { RestoreRequest } from "../../../src/services/database/restore-request.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";

@TestClass
export class RestoreRequestTests {
  private static readonly BACKUP: string = "notes-daily-20261001T080000Z.sqlite";
  private static readonly OLDER: string = "notes-daily-20260930T080000Z.sqlite";

  @TestMethod
  @TestData(RestoreState.Moving)
  @TestData(RestoreState.Returning)
  public async leavesARestoreThatIsUnderWayAsItIs(state: RestoreState): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const database = path.join(folder.path, "notes.sqlite");
    await new RestoreRequest(RestoreRequestTests.OLDER, "20261002T080000Z", state, null, "7 4096 1").writeAsync(database);
    const calls: string[] = [];

    await RestoreRequestTests.askAsync(database, calls);

    Assert.areEqual("confirm,accept", calls.join());
    Assert.areEqual(`${RestoreRequestTests.OLDER} 20261002T080000Z ${state}`, await RestoreRequestTests.describeAsync(database));
  }

  @TestMethod
  @TestData(null)
  @TestData("unreadable")
  @TestData("notes-daily-20260930T080000Z.sqlite\n20261002T080000Z\nAsked\n\n\n|||\n\n")
  public async takesThePlaceOfARequestThatHasNothingToFinish(earlier: string | null): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const database = path.join(folder.path, "notes.sqlite");
    if (!Object.isNull(earlier))
      await writeFile(`${database}-restore`, earlier);
    const calls: string[] = [];

    await RestoreRequestTests.askAsync(database, calls);

    Assert.areEqual("protect,confirm,accept", calls.join());
    const stamp = earlier?.includes("Asked") === true ? "20261002T080000Z" : "20261003T080000Z";
    Assert.areEqual(`${RestoreRequestTests.BACKUP} ${stamp} Asked`, await RestoreRequestTests.describeAsync(database));
    Assert.areEqual("notes.sqlite-restore", (await readdir(folder.path)).join());
  }

  @TestMethod
  @TestData(null)
  @TestData("notes-daily-20260930T080000Z.sqlite\n20261002T080000Z\nAsked\n\n\n|||\n\n")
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
        .askAsync(database, () => Promise.resolve(), refuse, () => calls.push("accept"), new TextOutputFixture()), Error);

    Assert.areEqual("Something runs.", error.message);
    Assert.areEqual(String.empty, calls.join());
    Assert.areEqual(Object.isNull(earlier) ? String.empty : "notes.sqlite-restore", (await readdir(folder.path)).join());
    Assert.areEqual(earlier, Object.isNull(earlier) ? null : await readFile(`${database}-restore`, "utf8"));
  }

  @TestMethod
  @TestData(null)
  @TestData("8 5 2")
  public async keepsWhatAnEarlierRequestKnowsOfItsCopyAndOfTheFilesItMoved(copy: string | null): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const database = path.join(folder.path, "notes.sqlite");
    const found = new FoundSet("found-1", ["copy", "damaged-1"], DatabaseSet.ofDatabase("7 6 1"));
    await new RestoreRequest(RestoreRequestTests.OLDER, "20261002T080000Z", RestoreState.Asked, "9 1", copy, DatabaseSet.none, null, [found])
      .writeAsync(database);

    await RestoreRequestTests.askAsync(database, []);

    Assert.areEqual(`${RestoreRequestTests.BACKUP}\n20261002T080000Z\nAsked\n9 1\n${copy ?? String.empty}\n|||\n\nfound-1:copy,damaged-1:7 6 1|||\n`,
      await readFile(`${database}-restore`, "utf8"));
    Assert.areEqual(await readFile(`${database}-restore`, "utf8"), String(await RestoreRequest.readAsync(database)));
  }

  @TestMethod
  public async replacesNoUnreadableRequestWhileALogIsWithoutItsDatabase(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const database = path.join(folder.path, "notes.sqlite");
    await writeFile(`${database}-restore`, "unreadable");
    await writeFile(`${database}-wal`, "log");
    const calls: string[] = [];
    const output = new TextOutputFixture();

    const isAsked = await RestoreRequestTests.askAsync(database, calls, output);
    await writeFile(database, "damaged");
    const isAskedLater = await RestoreRequestTests.askAsync(database, calls, output);

    Assert.areEqual("false true protect,confirm,accept", `${String(isAsked)} ${String(isAskedLater)} ${calls.join()}`);
    Assert.isTrue(output.text.startsWith(`The restore request of ${database} can't be read`), output.text);
  }

  @TestMethod
  public async publishesNothingWhenTheBackupCannotBeProtected(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const database = path.join(folder.path, "notes.sqlite");
    const calls: string[] = [];

    await Assert.throwsAsync(() => new RestoreRequest(RestoreRequestTests.BACKUP, "20261003T080000Z")
      .askAsync(database, () => Promise.reject(new Error("The drive refused.")), () => calls.push("confirm"),
        () => calls.push("accept"), new TextOutputFixture()), Error);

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

  private static askAsync(database: string, calls: string[], output: TextOutputFixture = new TextOutputFixture()): Promise<boolean> {
    return new RestoreRequest(RestoreRequestTests.BACKUP, "20261003T080000Z").askAsync(database, () => {
      calls.push("protect");
      return Promise.resolve();
    }, () => calls.push("confirm"), () => calls.push("accept"), output);
  }

  private static async describeAsync(database: string): Promise<string> {
    const request = await RestoreRequest.readAsync(database);
    return `${String(request?.backup)} ${String(request?.stamp)} ${String(request?.state)}`;
  }
}
