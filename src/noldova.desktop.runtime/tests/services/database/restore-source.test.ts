/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import streams from "node:stream/promises";
import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { RuntimeException } from "../../../src/exceptions/runtime.exception.js";
import { RestoreDrive } from "../../../src/services/database/restore-drive.js";
import { RestoreSource } from "../../../src/services/database/restore-source.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";

@TestClass
export class RestoreSourceTests {
  private static readonly BACKUP: string = "notes-daily-20261001T080000Z.sqlite";

  @TestMethod
  public async fillsOnlyTheCopyThatWasMadeForIt(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const source = await RestoreSourceTests.createAsync(folder.path);
    const copy = path.join(folder.path, "copy");
    const origin = await new RestoreDrive().createAsync(copy);
    await rename(copy, `${copy}-moved`);
    await writeFile(copy, "theirs");

    await Assert.throwsAsync(() => source.fillAsync(RestoreSourceTests.BACKUP, copy, origin), RuntimeException);

    Assert.areEqual("theirs", await readFile(copy, "utf8"));
    Assert.areEqual(0, (await readFile(`${copy}-moved`)).length);
  }

  @TestMethod
  @TestData("another file takes the copy's name")
  @TestData("the copy is gone")
  @TestData("a log appears beside it")
  public async changesNoOtherFileThatAppearsWhileItCopies(what: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const source = await RestoreSourceTests.createAsync(folder.path);
    const copy = path.join(folder.path, "copy");
    const origin = await new RestoreDrive().createAsync(copy);
    const backup = await readFile(path.join(folder.path, "backups", RestoreSourceTests.BACKUP));
    const theirs = what === "a log appears beside it" ? `${copy}-wal` : copy;
    const pipe = streams.pipeline;
    const piping = mock.method(streams, "pipeline", async (from: NodeJS.ReadableStream, to: NodeJS.WritableStream): Promise<void> => {
      await pipe(from, to);
      if (theirs === copy)
        await rename(copy, `${copy}-moved`);
      if (what !== "the copy is gone")
        await writeFile(theirs, backup);
    });
    syncBuiltinESMExports();
    try {
      await Assert.throwsAsync(() => source.fillAsync(RestoreSourceTests.BACKUP, copy, origin), RuntimeException);
    }
    finally {
      piping.mock.restore();
      syncBuiltinESMExports();
    }

    Assert.isTrue(what === "the copy is gone" || backup.equals(await readFile(theirs)));
  }

  private static async createAsync(folder: string): Promise<RestoreSource> {
    const backups = path.join(folder, "backups");
    await mkdir(backups);
    const database = new DatabaseSync(path.join(backups, RestoreSourceTests.BACKUP));
    database.exec("CREATE TABLE items (name TEXT)");
    database.close();
    return new RestoreSource("notes", backups, folder, [], () => Promise.resolve(null));
  }
}
