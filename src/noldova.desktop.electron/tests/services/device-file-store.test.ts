/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { JsonException, type JsonValue } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { DeviceFileStore } from "@noldova/desktop.electron";
import { FolderCreation } from "@noldova/desktop.runtime";

import { CodedError } from "../fixtures/coded-error.fixture.js";
import { FailingFileCallFixture } from "../fixtures/failing-file-call.fixture.js";

@TestClass
export class DeviceFileStoreTests {
  @TestMethod
  public async readsNothingBeforeTheFirstWriteThenKeepsTheLastOfWritesMadeTogether(): Promise<void> {
    await DeviceFileStoreTests.withFolderAsync(async root => {
      const folder = join(root, "device");
      const store = new DeviceFileStore(folder, "appearance.json");

      const before = await store.readAsync();
      await Promise.all([store.writeAsync({ "desktop.mode": "Dark" }), store.writeAsync({ "desktop.mode": "Light", "desktop.panelSize": 14 })]);

      Assert.isNull(before);
      Assert.areEqual(JSON.stringify({ "desktop.mode": "Light", "desktop.panelSize": 14 }), JSON.stringify(await new DeviceFileStore(folder, "appearance.json").readAsync()));
      Assert.areEqual("{\"desktop.mode\":\"Light\",\"desktop.panelSize\":14}", await readFile(join(folder, "appearance.json"), "utf8"));
      Assert.isFalse(existsSync(join(folder, "appearance.json.tmp")));
    });
  }

  @TestMethod
  public async readsWhatTheWriteBeforeItKeptAndNothingOfTheWriteAfterIt(): Promise<void> {
    await DeviceFileStoreTests.withFolderAsync(async folder => {
      const store = new DeviceFileStore(folder, "appearance.json");

      const [, first, , second] = await Promise.all([
        store.writeAsync({ "desktop.mode": "Dark" }), store.readAsync(), store.writeAsync({ "desktop.mode": "Light" }), store.readAsync()
      ]);

      Assert.areEqual("{\"desktop.mode\":\"Dark\"} {\"desktop.mode\":\"Light\"}", `${JSON.stringify(first)} ${JSON.stringify(second)}`);
    });
  }

  @TestMethod
  public async keepsEachFileOfAFolderApart(): Promise<void> {
    await DeviceFileStoreTests.withFolderAsync(async folder => {
      await new DeviceFileStore(folder, "appearance.json").writeAsync({ "desktop.mode": "Dark" });
      await new DeviceFileStore(folder, "device-state.json").writeAsync({ trayCloseHintShown: true });

      Assert.areEqual("{\"desktop.mode\":\"Dark\"}", JSON.stringify(await new DeviceFileStore(folder, "appearance.json").readAsync()));
      Assert.areEqual("{\"trayCloseHintShown\":true}", await readFile(join(folder, "device-state.json"), "utf8"));
    });
  }

  @TestMethod
  public async letsOnlyThePersonsOwnAccountReadTheFileAlsoWhenItIsWrittenToLast(): Promise<void> {
    await DeviceFileStoreTests.withFolderAsync(async folder => {
      const store = new DeviceFileStore(folder, "kept-texts.json");

      await store.writeAsync({ text: "One" }, true);

      Assert.areEqual("{\"text\":\"One\"}", await readFile(join(folder, "kept-texts.json"), "utf8"));
      Assert.areEqual(process.platform === "win32" ? 0o666 : 0o600, (await stat(join(folder, "kept-texts.json"))).mode & 0o777);
    });
  }

  @TestMethod
  public refusesAnEmptyFileName(): void {
    Assert.areEqual("fileName", Assert.throws(() => new DeviceFileStore("/devices/this", " "), ArgumentException).parameterName);
  }

  @TestMethod
  public async refusesAFileThatIsNotAJsonObject(): Promise<void> {
    await DeviceFileStoreTests.withFolderAsync(async folder => {
      const store = new DeviceFileStore(folder, "appearance.json");

      await writeFile(join(folder, "appearance.json"), "{\"desktop.mode\":");
      Assert.areEqual("$: The text is not valid JSON.", (await Assert.throwsAsync(() => store.readAsync(), JsonException)).message);
      await writeFile(join(folder, "appearance.json"), "[\"Dark\"]");
      await Assert.throwsAsync(() => store.readAsync(), JsonException);
    });
  }

  @TestMethod
  public async triesAFailedReadTwiceMoreAndCountsOnlyAMissingFileAsNoneAtOnce(): Promise<void> {
    await DeviceFileStoreTests.withFolderAsync(async folder => {
      const file = join(folder, "kept-texts.json");
      await writeFile(file, "{\"text\":\"One\"}");
      const store = new DeviceFileStore(folder, "kept-texts.json");

      const [read, readCalls] = await (async () => {
        using failing = new FailingFileCallFixture("readFile", file, "EIO", [0, 1]);
        return [await store.readAsync(), failing.calls] as const;
      })();
      const [failure, failureCalls] = await (async () => {
        using failing = new FailingFileCallFixture("readFile", file, "EIO");
        return [await Assert.throwsAsync(() => store.readAsync(), CodedError), failing.calls] as const;
      })();
      const [missing, missingCalls] = await (async () => {
        using failing = new FailingFileCallFixture("readFile", file, "ENOENT");
        return [await store.readAsync(), failing.calls] as const;
      })();

      Assert.areEqual("{\"text\":\"One\"}", JSON.stringify(read));
      Assert.areEqual("EIO", failure.code);
      Assert.isNull(missing);
      Assert.areEqual("3,3,1", [readCalls, failureCalls, missingCalls].join(","));
      Assert.areEqual("{\"text\":\"One\"}", JSON.stringify(await store.readAsync()));
    });
  }

  @TestMethod
  public async rejectsAWriteItCannotMakeAndStillMakesTheNext(): Promise<void> {
    await DeviceFileStoreTests.withFolderAsync(async root => {
      const blocked = join(root, "file");
      await writeFile(blocked, String.empty);
      const store = new DeviceFileStore(join(blocked, "device"), "appearance.json");
      const working = new DeviceFileStore(root, "appearance.json");

      await Assert.throwsAsync(() => store.writeAsync({ "desktop.mode": "Dark" }), Error);
      await Assert.throwsAsync(() => store.writeAsync({ "desktop.mode": "Light" }), Error);
      await working.writeAsync({ "desktop.mode": "Light" });

      Assert.areEqual(JSON.stringify({ "desktop.mode": "Light" }), JSON.stringify(await working.readAsync()));
    });
  }

  @TestMethod
  public async removesTheFileAfterTheWriteInProgressAndAcceptsAMissingOne(): Promise<void> {
    await DeviceFileStoreTests.withFolderAsync(async folder => {
      const store = new DeviceFileStore(folder, "update-ready.json");

      await Promise.all([store.writeAsync({ version: "1.3.0" }), store.deleteAsync()]);
      await store.deleteAsync();

      Assert.isFalse(existsSync(join(folder, "update-ready.json")));
      Assert.isNull(await store.readAsync());
    });
  }

  @TestMethod
  public async removesTheFileAfterAWriteItCouldNotMake(): Promise<void> {
    await DeviceFileStoreTests.withFolderAsync(async folder => {
      const store = new DeviceFileStore(folder, "update-ready.json");
      const circular: Record<string, JsonValue> = { version: "1.3.0" };
      circular["self"] = circular;

      await store.writeAsync({ version: "1.2.0" });
      const write = store.writeAsync(circular);
      const deletion = store.deleteAsync();

      await Assert.throwsAsync(() => write, TypeError);
      await deletion;
      Assert.isFalse(existsSync(join(folder, "update-ready.json")));
    });
  }

  @TestMethod
  public async leavesNoTemporaryFileAfterAWriteThatFailedAndRemovesOneThatWasCutOff(): Promise<void> {
    await DeviceFileStoreTests.withFolderAsync(async folder => {
      await mkdir(join(folder, "kept-texts.json"));
      await Assert.throwsAsync(() => new DeviceFileStore(folder, "kept-texts.json").writeAsync({ text: "One" }), Error);
      const failed = await readdir(folder);
      await writeFile(join(folder, "device-state.json.tmp"), "{\"text\":");

      await new DeviceFileStore(folder, "device-state.json").deleteAsync();

      Assert.areEqual("kept-texts.json|kept-texts.json", `${failed.join(",")}|${(await readdir(folder)).join(",")}`);
    });
  }

  private static async withFolderAsync(run: (folder: string) => Promise<void>): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-device-files-");
    try {
      await run(folder);
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }
}
