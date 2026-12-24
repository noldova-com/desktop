/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import fs from "node:fs";
import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import path from "node:path";
import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { RestoreDrive } from "../../../src/services/database/restore-drive.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { ErrorCodeFixture } from "../../fixtures/error-code.fixture.js";

@TestClass
export class RestoreDriveTests {
  @TestMethod
  public async neverReplacesAFileThatAppearsWhileItTriesAgain(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const from = path.join(folder.path, "from");
    const to = path.join(folder.path, "to");
    await writeFile(from, "ours");
    const link = fs.promises.link;
    let attempts = 0;
    const linking = mock.method(fs.promises, "link", async (...values: Parameters<typeof fs.promises.link>): Promise<void> => {
      if (++attempts > 1)
        return link(...values);
      await writeFile(to, "theirs");
      throw Object.assign(new Error("EBUSY: resource busy or locked"), { code: "EBUSY" });
    });
    syncBuiltinESMExports();
    let error: Error;
    try {
      error = await Assert.throwsAsync(() => new RestoreDrive().linkAsync(from, to), Error);
    }
    finally {
      linking.mock.restore();
      syncBuiltinESMExports();
    }

    Assert.areEqual("EEXIST 2", `${String(ErrorCodeFixture.of(error))} ${attempts}`);
    Assert.areEqual("ours theirs", `${await readFile(from, "utf8")} ${await readFile(to, "utf8")}`);
  }

  @TestMethod
  public async knowsAFileUnderANewNameAndRemovesOnlyThatFile(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const drive = new RestoreDrive();
    const [first, second, other] = ["first", "second", "other"].map(t => path.join(folder.path, t));
    const origin = await drive.createAsync(String(first));
    await writeFile(String(first), "ours");
    const print = String(await drive.identifyAsync(String(first)));
    await drive.linkAsync(String(first), String(second));
    await writeFile(String(other), "ours");
    const prints = [await drive.identifyAsync(String(second)), await drive.identifyAsync(String(other))];
    const isSameOrigin = origin === await drive.findOriginAsync(String(second));
    await rename(String(other), String(first));

    await drive.removeAsync(String(first), print);
    await drive.removeAsync(String(second), print);
    await drive.removeAsync(String(second), print);

    Assert.areEqual("true false true", `${String(prints[0] === print)} ${String(prints[1] === print)} ${String(isSameOrigin)}`);
    Assert.areEqual("first", (await readdir(folder.path)).join());
    Assert.isNull(await drive.identifyAsync(String(second)));
    Assert.isNull(await drive.findOriginAsync(String(second)));
  }

  @TestMethod
  public async asksBeforeEveryTryWhetherItMayStillRemoveTheFile(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "file");
    await writeFile(file, "ours");
    const drive = new RestoreDrive();
    const print = String(await drive.identifyAsync(file));
    let asked = 0;
    const removing = mock.method(fs.promises, "unlink", () =>
      Promise.reject(Object.assign(new Error("EBUSY: resource busy or locked"), { code: "EBUSY" })));
    syncBuiltinESMExports();
    let error: Error;
    try {
      error = await Assert.throwsAsync(() => drive.removeAsync(file, print, () =>
        ++asked === 3 ? Promise.reject(new Error("The other name changed.")) : Promise.resolve()), Error);
    }
    finally {
      removing.mock.restore();
      syncBuiltinESMExports();
    }

    Assert.areEqual("The other name changed. 3 2", `${error.message} ${asked} ${removing.mock.callCount()}`);
    Assert.areEqual("ours", await readFile(file, "utf8"));
  }

  @TestMethod
  public async makesAFolderOnlyWhereNoneIsAndRemovesOnlyAnEmptyOne(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const drive = new RestoreDrive();
    const place = path.join(folder.path, "found");

    const isMade = [await drive.createFolderAsync(place), await drive.createFolderAsync(place)];
    await mkdir(path.join(place, "inside"));
    await drive.removeEmptyFolderAsync(place);
    const left = await readdir(folder.path, { recursive: true });
    await drive.removeEmptyFolderAsync(path.join(place, "inside"));
    await drive.removeEmptyFolderAsync(place);
    await drive.removeEmptyFolderAsync(place);

    Assert.areEqual("true,false", isMade.join());
    Assert.areEqual(2, left.length);
    Assert.areEqual(String.empty, (await readdir(folder.path)).join());
    Assert.areEqual("-", await drive.identifyAsync(folder.path));
    await Assert.throwsAsync(() => drive.createFolderAsync(path.join(place, "below", "it")), Error);
    await Assert.throwsAsync(() => drive.removeEmptyFolderAsync(`${folder.path}\0`), Error);
  }
}
