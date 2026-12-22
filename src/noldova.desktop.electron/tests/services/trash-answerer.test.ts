/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, realpath, rm, symlink, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { type JsonObject, JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { Event, FailureCode, Response, ShellEvents, TrashCommand } from "@noldova/desktop.protocol";
import { FolderCreation } from "@noldova/desktop.runtime";

import { Condition } from "../fixtures/condition.fixture.js";
import { DiskFilesFixture } from "../fixtures/disk-files.fixture.js";
import { FakeDeviceIdentity } from "../fixtures/fake-device-identity.fixture.js";
import { FakeElectron } from "../fixtures/fake-electron.fixture.js";
import { FakeMainProcessEnvironment } from "../fixtures/fake-main-process-environment.fixture.js";
import { FakeRuntimeConnection } from "../fixtures/fake-runtime-connection.fixture.js";
import { FakeRuntimeLauncher } from "../fixtures/fake-runtime-launcher.fixture.js";
import { MainProcessStartFixture } from "../fixtures/main-process-start.fixture.js";
import { StartedMainProcessFixture } from "../fixtures/started-main-process.fixture.js";
import { WindowsDiskFixture } from "../fixtures/windows-disk.fixture.js";

@TestClass
export class TrashAnswererTests {
  private static readonly REFUSED: string = "An item was not moved to the trash: ";
  private static readonly INVALID: string = "The runtime sent a trash command that is not valid, so it was not answered: ";

  private calls: number = 0;

  @TestMethod
  public movesAFileAFolderAndALinkEvenOneThatLeadsNowhereByTheirOwnPath(): Promise<void> {
    return TrashAnswererTests.runAsync(async folder => {
      const started = await TrashAnswererTests.startAsync();
      await writeFile(path.join(folder, "draft.txt"), "text");
      await mkdir(path.join(folder, "old"));
      await symlink(path.join(folder, "old"), path.join(folder, "linked"), "junction");
      await symlink(path.join(folder, "gone"), path.join(folder, "broken"), "junction");
      const names = ["draft.txt", "old", "linked", "broken"];

      const answers: JsonObject[] = [];
      for (const name of names)
        answers.push(await this.moveAsync(started, folder, name));

      Assert.areEqual(JSON.stringify(names.map((_, index) => ({ call: index + 1 }))), JSON.stringify(answers));
      Assert.areEqual(JSON.stringify(names.map(t => path.join(folder, t))), JSON.stringify(started.electron.shell.trashed));
    });
  }

  @TestMethod
  public refusesAFolderThatIsOrLiesBehindALinkOneNotAbsoluteOrNotAFolderAndAMissingItem(): Promise<void> {
    return TrashAnswererTests.runAsync(async folder => {
      const started = await TrashAnswererTests.startAsync();
      await mkdir(path.join(folder, "real", "inner"), { recursive: true });
      await writeFile(path.join(folder, "real", "draft.txt"), "text");
      await writeFile(path.join(folder, "real", "inner", "draft.txt"), "text");
      await symlink(path.join(folder, "real"), path.join(folder, "linked"), "junction");
      const folders = [path.join(folder, "linked"), path.join(folder, "linked", "inner"), path.join(folder, "real") + path.sep, "real", path.join(folder, "real", "draft.txt"),
        path.join(folder, "gone"), folder];

      const failures: unknown[] = [];
      for (const place of folders)
        failures.push((await this.moveAsync(started, place, "draft.txt"))["failure"]);

      Assert.areEqual("Unsafe,Unsafe,Unsafe,Unsafe,Unsafe,Missing,Missing", failures.join(","));
      Assert.areEqual(0, started.electron.shell.trashed.length);
    });
  }

  @TestMethod
  public async refusesOnWindowsANameThatReadsAsAnotherAndAFolderThatNamesAnotherComputer(): Promise<void> {
    const started = await TrashAnswererTests.startAsync("win32");

    const failures = [
      (await this.moveAsync(started, "C:\\data", "a:b"))["failure"], (await this.moveAsync(started, "C:\\data", "a\\b"))["failure"],
      (await this.moveAsync(started, "C:\\data", "a."))["failure"], (await this.moveAsync(started, "\\\\server\\share", "a"))["failure"]
    ];

    Assert.areEqual("Unsafe,Unsafe,Unsafe,Unsafe", failures.join(","));
    Assert.areEqual(0, started.electron.shell.trashed.length);
  }

  @TestMethod
  @TestData("linux", "/no-such-folder-of-the-trash")
  @TestData("win32", "C:\\no-such-folder-of-the-trash")
  public async saysThatAnItemIsMissingByEachSystemsOwnPaths(platform: string, folder: string): Promise<void> {
    const started = await TrashAnswererTests.startAsync(platform);

    Assert.areEqual("Missing", (await this.moveAsync(started, folder, "draft.txt"))["failure"]);
    Assert.areEqual(0, started.electron.shell.trashed.length);
  }

  @TestMethod
  public saysWhenTheSystemRefusesOrTheItemCannotBeReadAndLogsWhyWithoutThePath(): Promise<void> {
    return TrashAnswererTests.runAsync(async folder => {
      const started = await TrashAnswererTests.startAsync();
      await writeFile(path.join(folder, "draft.txt"), "text");

      started.electron.shell.trashFailure = new Error("The file “draft.txt” doesn’t exist.");
      const refused = await this.moveAsync(started, folder, "draft.txt");
      const unreadable = await TrashAnswererTests.startAsync(process.platform, `EACCES: permission denied, lstat '${path.join(folder, "draft.txt")}'`);
      const denied = await this.moveAsync(unreadable, folder, "draft.txt");

      Assert.areEqual("Refused,Refused", [refused["failure"], denied["failure"]].join(","));
      Assert.areEqual(`${TrashAnswererTests.REFUSED}the system gave no error code`, MainProcessStartFixture.readErrors(started.process, TrashAnswererTests.REFUSED).join("\n"));
      Assert.areEqual(`${TrashAnswererTests.REFUSED}EACCES`, MainProcessStartFixture.readErrors(unreadable.process, TrashAnswererTests.REFUSED).join("\n"));
      Assert.areEqual(0, unreadable.electron.shell.trashed.length);
    });
  }

  @TestMethod
  public givesANewRuntimeNoAnswerToACommandOfTheOneBeforeIt(): Promise<void> {
    return TrashAnswererTests.runAsync(async folder => {
      const next = new FakeRuntimeConnection();
      const { electron, launcher, connection } = await TrashAnswererTests.startAsync(process.platform, null, next);
      const moved = Promise.withResolvers<void>();
      electron.shell.trashHold = moved.promise;
      await writeFile(path.join(folder, "draft.txt"), "text");

      launcher.listener?.onEvent(new Event(ShellEvents.trashCommand, new TrashCommand(1, folder, "draft.txt").toJson()));
      await Condition.waitAsync(() => electron.shell.trashed.length === 1);
      launcher.listener?.onDisconnected(null);
      await Condition.waitAsync(() => next.calls.length > 0);
      moved.resolve();
      await Condition.waitAsync(() => TrashAnswererTests.answers(connection).length === 1);

      Assert.areEqual(0, TrashAnswererTests.answers(next).length);
    });
  }

  @TestMethod
  public async logsACommandThatIsNotValidAndLeavesItUnansweredAndLetsNoWindowAnswerOne(): Promise<void> {
    const platform = "linux";
    const { electron, launcher, connection, process } = await TrashAnswererTests.startAsync(platform);
    const event = MainProcessStartFixture.trustedEvent(platform, MainProcessStartFixture.firstWindow(electron).webContents.id);
    electron.ipcMain.send("desktop:page", event, "first");

    launcher.listener?.onEvent(new Event(ShellEvents.trashCommand, { call: 1, folder: "/data", name: "../etc" }));
    await Condition.waitAsync(() => MainProcessStartFixture.readErrors(process, TrashAnswererTests.INVALID).length === 1);
    const answered = Response.fromJson(await electron.ipcMain.invoke("desktop:request", event, "desktop.trashAnswered", { call: 1 }, "first"));

    Assert.areEqual(0, TrashAnswererTests.answers(connection).length);
    Assert.areEqual(0, electron.shell.trashed.length);
    Assert.areEqual(FailureCode.Unauthorized, answered.failure?.code);
  }

  private static async runAsync(run: (folder: string) => Promise<void>): Promise<void> {
    const folder = await realpath(await FolderCreation.createTemporaryAsync("desktop-trash-"));
    try {
      await run(folder);
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  private static async startAsync(platform: string = process.platform, unreadable: string | null = null,
    ...later: readonly FakeRuntimeConnection[]): Promise<StartedMainProcessFixture> {
    const connection = new FakeRuntimeConnection();
    const launcher = new FakeRuntimeLauncher(connection, ...later);
    const environment = new FakeMainProcessEnvironment(platform);
    const disk = new WindowsDiskFixture();
    environment.programs.answers = (file, programArguments) => disk.answer(file, programArguments);
    if (!Object.isNull(unreadable))
      environment.diskFiles = new DiskFilesFixture(Object.assign(new Error(unreadable), { code: "EACCES" }));
    const electron = await MainProcessStartFixture.startReadyAsync(platform, launcher, new FakeElectron(), new FakeDeviceIdentity(), environment);
    return new StartedMainProcessFixture(electron, launcher, connection, environment);
  }

  private static answers(connection: FakeRuntimeConnection): JsonObject[] {
    return connection.calls.flatMap((t, i) => t === "desktop.trashAnswered" ? [JsonReader.fromValue(connection.payloads[i]).toJson()] : []);
  }

  private async moveAsync(started: StartedMainProcessFixture, folder: string, name: string): Promise<JsonObject> {
    const call = ++this.calls;
    started.launcher.listener?.onEvent(new Event(ShellEvents.trashCommand, new TrashCommand(call, folder, name).toJson()));
    await Condition.waitAsync(() => TrashAnswererTests.answers(started.connection).some(t => t["call"] === call));
    const answer = TrashAnswererTests.answers(started.connection).find(t => t["call"] === call);
    Assert.isDefined(answer);
    return answer;
  }
}
