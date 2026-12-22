/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, realpath, symlink, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { type JsonValue, JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { QualifiedName, Request, ShellEvents, ShellMethods, TrashAnswered, TrashFailureKind } from "@noldova/desktop.protocol";
import { RuntimeBuild } from "@noldova/desktop.runtime";

import { MethodFailureException } from "../../../src/exceptions/method-failure.exception.js";
import { EventChannel } from "../../../src/models/event-channel.js";
import { ModuleTrash } from "../../../src/services/trash/module-trash.js";
import { TrashCenter } from "../../../src/services/trash/trash-center.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { ModuleSourceFixture } from "../../fixtures/module-source.fixture.js";
import { RuntimeHostFixture } from "../../fixtures/runtime-host.fixture.js";
import { UpdateBarrierFixture } from "../../fixtures/update-barrier.fixture.js";

@TestClass
export class ModuleTrashTests {
  private static readonly MAIN: number = 7;
  private static readonly OUTSIDE: string = "InvalidParams: The folder is outside the module's own data and work folders, so nothing was moved to the trash.";
  private static readonly NOT_FOLDER: string = "InvalidParams: The folder is a link or not a folder, so nothing was moved to the trash.";
  private static readonly NAME: string = "InvalidParams: An item to move to the trash is named by its name in its folder, never by a path, so nothing was moved.";
  private static readonly MISSING: string = "NotFound: The item is no longer there, so nothing was moved to the trash.";
  private static readonly PART: string = [
    "export class RuntimePart {",
    "  async activateAsync(context) {",
    "    context.registerMethod(\"notes.echo\", { handleAsync: async request => {",
    "      const folder = request.payload.isWork ? await context.getWorkFolderAsync() : context.moduleFolder;",
    "      return await context.trash.moveAsync(folder, request.payload.name) ?? null;",
    "    } });",
    "  }",
    String.empty,
    "  async deactivateAsync() {",
    "  }",
    "}",
    String.empty
  ].join("\n");

  private readonly commands: JsonValue[] = [];

  @TestMethod
  public async asksForAnItemOfItsFoldersAndTheirFoldersByTheRealFolderAndTheName(): Promise<void> {
    await using temporary = await TemporaryFolderFixture.createAsync();
    const { data, work } = await ModuleTrashTests.createFoldersAsync(temporary.path);
    const inner = path.join(data, "chats", "one");
    await mkdir(inner, { recursive: true });
    const trash = this.createTrash([data, work, path.join(temporary.path, "missing")]);

    const outcomes = [
      await ModuleTrashTests.outcomeAsync(trash.moveAsync(data, "draft.txt")),
      await ModuleTrashTests.outcomeAsync(trash.moveAsync(work, ".cache")),
      await ModuleTrashTests.outcomeAsync(trash.moveAsync(inner + path.sep, "linked"))
    ];

    Assert.areEqual("moved,moved,moved", outcomes.join(","));
    Assert.areEqual(JSON.stringify([
      { call: 1, folder: await realpath(data), name: "draft.txt" }, { call: 2, folder: await realpath(work), name: ".cache" },
      { call: 3, folder: await realpath(inner), name: "linked" }
    ]), JSON.stringify(this.commands));
  }

  @TestMethod
  public async refusesAFolderOutsideItsOwnOneThatIsALinkOrAFileAndAMissingOneAndAsksForNothing(): Promise<void> {
    await using temporary = await TemporaryFolderFixture.createAsync();
    const { data, work } = await ModuleTrashTests.createFoldersAsync(temporary.path);
    const outside = path.join(temporary.path, "outside");
    await mkdir(path.join(outside, "deep"), { recursive: true });
    await symlink(outside, path.join(data, "out"), "junction");
    await mkdir(path.join(data, "real"));
    await symlink(path.join(data, "real"), path.join(data, "in"), "junction");
    await writeFile(path.join(data, "file"), "text");
    const trash = this.createTrash([data, work]);

    const outcomes: string[] = [];
    for (const folder of [outside, temporary.path, `${data}-other`, path.join(data, "out"), path.join(data, "out") + path.sep, path.join(data, "in"), path.join(data, "file"),
      path.join(data, "out", "deep"), [data, "..", "..", "outside"].join(path.sep), path.join(data, "gone"), "data", "", `${data}\0`])
      outcomes.push(await ModuleTrashTests.outcomeAsync(trash.moveAsync(folder, "draft.txt")));

    Assert.areEqual([
      ModuleTrashTests.OUTSIDE, ModuleTrashTests.OUTSIDE, ModuleTrashTests.MISSING, ModuleTrashTests.NOT_FOLDER, ModuleTrashTests.NOT_FOLDER, ModuleTrashTests.NOT_FOLDER,
      ModuleTrashTests.NOT_FOLDER, ModuleTrashTests.OUTSIDE, ModuleTrashTests.OUTSIDE, ModuleTrashTests.MISSING, ModuleTrashTests.OUTSIDE, ModuleTrashTests.OUTSIDE,
      ModuleTrashTests.OUTSIDE
    ].join("\n"), outcomes.join("\n"));
    Assert.areEqual(0, this.commands.length);
  }

  @TestMethod
  public async passesOnAFailureThatSaysNothingIsMissing(): Promise<void> {
    await using temporary = await TemporaryFolderFixture.createAsync();
    const { data } = await ModuleTrashTests.createFoldersAsync(temporary.path);
    const loop = path.join(data, "loop");
    await symlink(loop, loop, "junction");

    const outcome = await ModuleTrashTests.outcomeAsync(this.createTrash([data]).moveAsync(path.join(loop, "inner"), "draft.txt"));

    Assert.isTrue(outcome.includes("ELOOP"), outcome);
    Assert.areEqual(0, this.commands.length);
  }

  @TestMethod
  public async refusesANameThatIsAPathAndOnWindowsOneThatReadsAsAnotherName(): Promise<void> {
    await using temporary = await TemporaryFolderFixture.createAsync();
    const { data } = await ModuleTrashTests.createFoldersAsync(temporary.path);

    const refused: string[] = [];
    for (const name of ["", ".", "..", "../outside", "a/b", "/"])
      refused.push(await ModuleTrashTests.outcomeAsync(this.createTrash([data], "linux").moveAsync(data, name)));
    for (const name of ["a\\b", "C:", "a.", "a "])
      refused.push(await ModuleTrashTests.outcomeAsync(this.createTrash([data], "win32").moveAsync(data, name)));

    Assert.areEqual(ModuleTrashTests.NAME, [...new Set(refused)].join("\n"));
    Assert.areEqual(0, this.commands.length);
  }

  @TestMethod
  public asksTheConnectedMainProcessForAModulesItemAndHandsThePartItsAnswer(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const echo = QualifiedName.parse("notes.echo");
      await fixture.startAsync(30_000, await fixture.writeModulesAsync([new ModuleSourceFixture("notes", ModuleTrashTests.PART)]));
      const folder = fixture.dataDirectory.locateModuleFolder("notes");
      await mkdir(folder, { recursive: true });
      const { connection: cli } = await fixture.handshakeAsync("cli", RuntimeBuild.identity);

      cli.sendMessages(new Request("cli:1", echo, { name: "draft.txt" }));
      const alone = await RuntimeHostFixture.readAnswerAsync(cli);
      const { connection: main } = await fixture.handshakeAsync("main", RuntimeBuild.identity, false);
      cli.sendMessages(new Request("cli:2", echo, { name: "draft.txt" }));
      const first = await UpdateBarrierFixture.readEventAsync(main, ShellEvents.trashCommand);
      cli.sendMessages(new Request("cli:3", ShellMethods.trashAnswered, new TrashAnswered(1, TrashFailureKind.Refused).toJson()));
      const forged = await RuntimeHostFixture.readAnswerAsync(cli);
      main.sendMessages(new Request("main:1", ShellMethods.trashAnswered, new TrashAnswered(1).toJson()));
      await RuntimeHostFixture.readAnswerAsync(main);
      const moved = await RuntimeHostFixture.readAnswerAsync(cli);
      cli.sendMessages(new Request("cli:4", echo, { name: "old", isWork: true }));
      const second = await UpdateBarrierFixture.readEventAsync(main, ShellEvents.trashCommand);
      main[Symbol.dispose]();
      const gone = await RuntimeHostFixture.readAnswerAsync(cli);

      Assert.areEqual("cli:1 Unavailable,cli:3 none,cli:2 none,cli:4 Unavailable", [alone, forged, moved, gone].map(t => `${t.id} ${t.failure?.code ?? "none"}`).join(","));
      Assert.areEqual(JSON.stringify([
        { call: 1, folder: await realpath(folder), name: "draft.txt" }, { call: 2, folder: await realpath(fixture.dataDirectory.locateWorkFolder("notes")), name: "old" }
      ]), JSON.stringify([first.payload, second.payload]));
    });
  }

  private createTrash(folders: readonly string[], platform?: string): ModuleTrash {
    const center: TrashCenter = new TrashCenter(new EventChannel(payload => {
      this.commands.push(payload);
      center.answer(ModuleTrashTests.MAIN, new TrashAnswered(JsonReader.fromValue(payload).readInteger("call")));
    }, () => undefined));
    center.check(ModuleTrashTests.MAIN);
    return new ModuleTrash(center, folders, platform);
  }

  private static async createFoldersAsync(root: string): Promise<{ readonly data: string; readonly work: string }> {
    const folders = { data: path.join(root, "modules", "notes"), work: path.join(root, "work", "notes") };
    await mkdir(folders.data, { recursive: true });
    await mkdir(folders.work, { recursive: true });
    return folders;
  }

  private static outcomeAsync(move: Promise<void>): Promise<string> {
    return move.then(() => "moved", (error: unknown) => error instanceof MethodFailureException ? `${error.failure.code}: ${error.failure.message}` : String(error));
  }
}
