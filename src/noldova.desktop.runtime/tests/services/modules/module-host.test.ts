/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import fs, { existsSync } from "node:fs";
import { readdir, rename } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import path from "node:path";
import { mock } from "node:test";

import "@noldova/context.core";
import { ArgumentException, ExceptionOptions } from "@noldova/context.exceptions";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { ModuleStatusList, QualifiedName, SettingDefinition, SettingKey, SettingLocality, SettingType, SettingValue } from "@noldova/desktop.protocol";
import {
  BackupGuard, DatabaseDamagedException, DataDirectory, type IRuntimePart, type IRuntimePartContext, MethodRegistry, Migration, ModuleActivationException, ModuleDatabase, ModuleDeclaration,
  ModuleHost, ModuleStoppingException, type OwnedProcess, ProcessSettings, ReadNotFinishedException, RequestContext, SettingsService, StartProgress, StartupTimeline, type ToolFailure,
  type ToolResult, ToolRisk, WorkTracker
} from "@noldova/desktop.runtime";

import { CorruptDatabaseFixture } from "../../fixtures/corrupt-database.fixture.js";
import { EventSinkFixture } from "../../fixtures/event-sink.fixture.js";
import { FileCloneFixture } from "../../fixtures/file-clone.fixture.js";
import { FullDiskFixture } from "../../fixtures/full-disk.fixture.js";
import { HeldWriterFixture } from "../../fixtures/held-writer.fixture.js";
import { ModuleDatabaseFixture } from "../../fixtures/module-database.fixture.js";
import { ModuleHostFixture } from "../../fixtures/module-host.fixture.js";
import { ProgramRequestFixture } from "../../fixtures/program-request.fixture.js";
import { ProgramFixture } from "../../fixtures/program.fixture.js";
import { RuntimePartFixture } from "../../fixtures/runtime-part.fixture.js";
import { SettingsFixture } from "../../fixtures/settings.fixture.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";
import { WaitFixture } from "../../fixtures/wait.fixture.js";
import { ToolHandlerFixture } from "../../fixtures/tool-handler.fixture.js";
import { UnreadableErrorFixture } from "../../fixtures/unreadable-error.fixture.js";

@TestClass
export class ModuleHostTests {
  @TestMethod
  public async marksEachModuleOnItsStartupTimelineOnceItHasActivatedOrBeenLeftOff(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    const lines: string[] = [];
    const timeline = new StartupTimeline(true, () => 1);
    timeline.attach(t => lines.push(t));
    const host = ModuleHostFixture.create([
      ModuleHostFixture.declare("notes", ["tasks"], "notes-runtime"),
      ModuleHostFixture.declare("tasks", [], "tasks-runtime")
    ], new Map<string, IRuntimePart>([["notes-runtime", new RuntimePartFixture("notes", [])], ["tasks-runtime", new RuntimePartFixture("tasks", [])]]));

    await host.activateAsync(settings.service, settings.processes, timeline);

    Assert.areEqual(JSON.stringify(["module tasks activated", "module notes activated"]),
      JSON.stringify(lines.map(t => /reached (?<phase>[^,]+?) at /u.exec(t)?.groups?.["phase"])));
  }

  @TestMethod
  public async activatesEachModuleAfterItsDependenciesAndReportsThemInThatOrder(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    const log: string[] = [];
    const store = new Map<string, string>([["first", "Write the plan"]]);
    let found: Map<unknown, unknown> | null = null;
    const parts = new Map<string, IRuntimePart>([
      ["notes-runtime", new RuntimePartFixture("notes", log, t => {
        found = t.getService("tasks.store", Map);
      })],
      ["tasks-runtime", new RuntimePartFixture("tasks", log, t => t.publishService("tasks.store", store))]
    ]);
    const host = ModuleHostFixture.create([
      ModuleHostFixture.declare("notes", ["tasks", "theme"], "notes-runtime"),
      ModuleHostFixture.declare("tasks", [], "tasks-runtime"),
      ModuleHostFixture.declare("theme", [], null)
    ], parts);

    const before = host.report.modules.length;
    await host.activateAsync(settings.service, settings.processes);

    Assert.areEqual(0, before);
    Assert.areEqual("activate tasks,activate notes", log.join(","));
    Assert.areEqual<unknown>(store, found);
    Assert.areEqual("tasks Active,theme Active,notes Active", ModuleHostTests.describe(host));
    Assert.areEqual(
      "{\"id\":\"notes\",\"version\":\"0.0.1\",\"displayName\":\"notes\",\"description\":\"notes\",\"dependencies\":[\"tasks\",\"theme\"],\"contributes\":{\"methods\":[\"notes.run\"]},\"state\":\"Active\"}",
      JSON.stringify(host.report.modules[2]?.toJson()));
  }

  @TestMethod
  public async recordsFailuresWithSafeCausesAndBlocksTheirDependents(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    const methods = new MethodRegistry();
    const diagnostics = new TextOutputFixture();
    const log: string[] = [];
    const parts = new Map<string, IRuntimePart | Error>([
      ["broken-runtime", new Error("Cannot find module /home/person/secret/broken.js")],
      ["failing-runtime", new RuntimePartFixture("failing", log, t => {
        t.registerMethod("failing.run", { handleAsync: async () => null });
        throw new Error("at /home/person/secret/failing.js:3");
      })]
    ]);
    const host = ModuleHostFixture.create([
      ModuleHostFixture.declare("broken", [], "broken-runtime"),
      ModuleHostFixture.declare("failing", [], "failing-runtime"),
      ModuleHostFixture.declare("notes", ["broken"], null),
      ModuleHostFixture.declare("orphan", ["missing"], null),
      ModuleHostFixture.declare("first", ["second"], null),
      ModuleHostFixture.declare("second", ["first"], null)
    ], parts, methods, diagnostics);

    await host.activateAsync(settings.service, settings.processes);
    await host.deactivateAsync();
    const written = diagnostics.text;

    Assert.areEqual(
      [
        "broken Failed Its runtime part could not be loaded.",
        "failing Failed Its runtime part failed to activate.",
        "orphan Blocked It depends on missing, which is not active. missing",
        "notes Blocked It depends on broken, which is not active. broken",
        "first Blocked It depends on second, which is not active. second",
        "second Blocked It depends on first, which is not active. first"
      ].join(","),
      ModuleHostTests.describe(host));
    Assert.isUndefined(methods.find(new QualifiedName("failing", "run")));
    Assert.areEqual("activate failing", log.join(","));
    Assert.isTrue(written.startsWith("The module broken 0.0.1: Its runtime part could not be loaded.\nError: Cannot find module /home/person/secret/broken.js\n"), written);
    Assert.isTrue(written.includes("The module failing 0.0.1: Its runtime part failed to activate.\nError: at /home/person/secret/failing.js:3\n"), written);
  }

  @TestMethod
  public async blocksAModuleWhoseDependencyIsAtAVersionItDoesNotAcceptAndSaysWhy(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    const needing = (id: string, dependency: string, version: string): ModuleDeclaration =>
      new ModuleDeclaration(id, "0.0.1", id, id, new Map([[dependency, version]]), null, new Map());
    const host = ModuleHostFixture.create([
      ModuleHostFixture.declare("tasks", [], null),
      needing("notes", "tasks", "0.0.1"),
      needing("journal", "tasks", "0.0.2"),
      needing("diary", "journal", "0.0.1"),
      needing("planner", "tasks", ">=0.0.1 <0.1.0"),
      needing("agenda", "tasks", ">=0.0.2 <0.1.0")
    ], new Map());

    await host.activateAsync(settings.service, settings.processes);

    Assert.areEqual(
      [
        "tasks Active",
        "notes Active",
        "journal Blocked It depends on tasks 0.0.2, and the app has tasks 0.0.1. tasks",
        "planner Active",
        "agenda Blocked It depends on tasks >=0.0.2 <0.1.0, and the app has tasks 0.0.1. tasks",
        "diary Blocked It depends on journal, which is not active. journal"
      ].join(","),
      ModuleHostTests.describe(host));
  }

  @TestMethod
  public async activatesAModuleAfterItsPresentOptionalDependenciesAndRunsItWithoutTheOthersSayingWhy(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    const diagnostics = new TextOutputFixture();
    const log: string[] = [];
    const zones = new Map<string, string>([["home", "Europe/Paris"]]);
    const found: unknown[] = [];
    const isMap = (t: object): t is Map<unknown, unknown> => t instanceof Map;
    const parts = new Map<string, IRuntimePart | Error>([
      ["notes-runtime", new RuntimePartFixture("notes", log, t => {
        found.push(t.findService("clock.zones", isMap), t.findService("theme.colors", isMap));
      })],
      ["clock-runtime", new RuntimePartFixture("clock", log, t => t.publishService("clock.zones", zones))],
      ["theme-runtime", new RuntimePartFixture("theme", log, t => t.publishService("theme.colors", new Map()))],
      ["broken-runtime", new Error("Cannot find module broken.js")]
    ]);
    const host = ModuleHostFixture.create([
      new ModuleDeclaration(
        "notes", "0.0.1", "notes", "notes", new Map(), "notes-runtime", new Map(), [], null, [], null, false,
        new Map([["clock", "0.0.1"], ["tasks", "0.0.1"], ["broken", "0.0.1"], ["orphan", "0.0.1"], ["theme", "0.0.2"]])),
      ModuleHostFixture.declare("clock", [], "clock-runtime"),
      ModuleHostFixture.declare("broken", [], "broken-runtime"),
      ModuleHostFixture.declare("orphan", ["missing"], null),
      ModuleHostFixture.declare("theme", [], "theme-runtime")
    ], parts, undefined, diagnostics);

    await host.activateAsync(settings.service, settings.processes);
    const written = diagnostics.text;

    Assert.areEqual("activate clock,activate theme,activate notes", log.join(","));
    Assert.areEqual<unknown>(zones, found[0]);
    Assert.isNull(found[1]);
    Assert.areEqual(
      "clock Active,broken Failed Its runtime part could not be loaded.,orphan Blocked It depends on missing, which is not active. missing,theme Active,notes Active",
      ModuleHostTests.describe(host));
    Assert.areEqual("clock,tasks,broken,orphan,theme", host.report.modules.at(-1)?.optionalDependencies.join(","));
    Assert.isTrue(written.includes(
      [
        "The module notes 0.0.1 runs without its optional dependency tasks: the app doesn't include it.",
        "The module notes 0.0.1 runs without its optional dependency broken: it is failed.",
        "The module notes 0.0.1 runs without its optional dependency orphan: it is blocked.",
        "The module notes 0.0.1 runs without its optional dependency theme: it needs theme 0.0.2, and the app has theme 0.0.1.\n"
      ].join("\n")), written);
    Assert.isFalse(written.includes("optional dependency clock"), written);
  }

  @TestMethod
  public async endsTheProgramsOfAPartThatDeactivatesAndStartsNoneAPartAskedForBeforeItFailedToActivate(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const log: string[] = [];
    const started: Promise<OwnedProcess>[] = [];
    const start = (context: IRuntimePartContext): void => {
      const launch = context.startProcessAsync(ProgramRequestFixture.create(folder.path, [ProgramFixture.WAIT]));
      void launch.catch(() => undefined);
      started.push(launch);
    };
    const parts = new Map<string, IRuntimePart>([
      ["failing-runtime", new RuntimePartFixture("failing", log, t => {
        start(t);
        throw new Error("The failing part gave up.");
      })],
      ["notes-runtime", new RuntimePartFixture("notes", log, start)]
    ]);
    const host = ModuleHostFixture.create([
      ModuleHostFixture.declare("failing", [], "failing-runtime"),
      ModuleHostFixture.declare("notes", [], "notes-runtime")
    ], parts);

    await host.activateAsync(settings.service, settings.processes);
    const [failed, notes] = started;
    Assert.isDefined(failed);
    Assert.isDefined(notes);
    await Assert.throwsAsync(() => failed, ModuleStoppingException);
    const running = await notes;
    const runningAfterActivation = settings.processes.programs.map(t => t.moduleId).join(",");
    await host.deactivateAsync();

    Assert.areEqual("notes", runningAfterActivation);
    Assert.isTrue(running.hasExited);
    Assert.areEqual(0, settings.processes.programs.length);
  }

  @TestMethod
  public async endsTheProgramsOfEveryPartTogetherWhenTheyDeactivate(): Promise<void> {
    await using settings = await SettingsFixture.createAsync([], new ProcessSettings(300, SettingsFixture.PROCESS_LIMITS.endMilliseconds));
    await using folder = await TemporaryFolderFixture.createAsync();
    const started: Promise<OwnedProcess>[] = [];
    const start = (context: IRuntimePartContext): void => {
      started.push(context.startProcessAsync(ProgramRequestFixture.create(folder.path, [ProgramFixture.STUBBORN])));
    };
    const parts = new Map<string, IRuntimePart>([
      ["tasks-runtime", new RuntimePartFixture("tasks", [], start)],
      ["notes-runtime", new RuntimePartFixture("notes", [], start)]
    ]);
    const host = ModuleHostFixture.create([
      ModuleHostFixture.declare("tasks", [], "tasks-runtime"),
      ModuleHostFixture.declare("notes", ["tasks"], "notes-runtime")
    ], parts);
    await host.activateAsync(settings.service, settings.processes);
    const programs = await Promise.all(started);
    await Promise.all(programs.map(t => ProgramFixture.readLineAsync(t)));
    const stops: string[] = [];
    const stopOwnedByAsync = settings.processes.stopOwnedByAsync.bind(settings.processes);
    settings.processes.stopOwnedByAsync = async (moduleId: string): Promise<void> => {
      stops.push(`stop ${moduleId}`);
      await stopOwnedByAsync(moduleId);
      stops.push(`stopped ${moduleId}`);
    };

    await host.deactivateAsync();

    Assert.areEqual("stop notes,stop tasks", stops.slice(0, 2).join(","));
    Assert.areEqual(4, stops.length);
    Assert.isTrue(programs.every(t => t.hasExited));
    Assert.areEqual(0, settings.processes.programs.length);
  }

  @TestMethod
  public async reportsAFailedStopWithTheOthersAfterEveryPartsProgramsEnded(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const started: Promise<OwnedProcess>[] = [];
    const start = (context: IRuntimePartContext): void => {
      started.push(context.startProcessAsync(ProgramRequestFixture.create(folder.path, [ProgramFixture.WAIT])));
    };
    const parts = new Map<string, IRuntimePart>([
      ["tasks-runtime", new RuntimePartFixture("tasks", [], start)],
      ["notes-runtime", new RuntimePartFixture("notes", [], start)]
    ]);
    const host = ModuleHostFixture.create([
      ModuleHostFixture.declare("tasks", [], "tasks-runtime"),
      ModuleHostFixture.declare("notes", ["tasks"], "notes-runtime")
    ], parts);
    await host.activateAsync(settings.service, settings.processes);
    const programs = await Promise.all(started);
    const failure = new Error("The notes' programs could not be checked.");
    const stopOwnedByAsync = settings.processes.stopOwnedByAsync.bind(settings.processes);
    settings.processes.stopOwnedByAsync = async (moduleId: string): Promise<void> => {
      await stopOwnedByAsync(moduleId);
      if (moduleId === "notes")
        throw failure;
    };

    const exception = await Assert.throwsAsync(() => host.deactivateAsync(), AggregateError);

    Assert.areEqual("One or more runtime parts failed to deactivate.", exception.message);
    Assert.areEqual<unknown>(failure, exception.errors[0]);
    Assert.areEqual(1, exception.errors.length);
    Assert.isTrue(programs.every(t => t.hasExited));
    Assert.areEqual(0, settings.processes.programs.length);
  }

  @TestMethod
  public async takesNoNewToolCallOnceAPartsDeactivationStarts(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    const handler = new ToolHandlerFixture();
    const outcomes: (ToolResult | ToolFailure)[] = [];
    let callAsync = (): Promise<ToolResult | ToolFailure> => Promise.reject(new Error("No session is open."));
    const part: IRuntimePart = {
      activateAsync: async context => {
        context.tools.register({
          name: "notes_search", description: "Searches the notes.", inputSchema: { type: "object" }, hints: { isReadOnly: true },
          risk: { default: ToolRisk.Low, maximum: ToolRisk.Low }, deadline: { default: 2_000, maximum: 5_000 }
        }, handler);
      },
      deactivateAsync: async () => {
        outcomes.push(await callAsync());
      }
    };
    const declaration = new ModuleDeclaration("notes", "0.0.1", "notes", "notes", new Map(), "notes-runtime", new Map([["tools", ["notes_search"]]]));
    const host = ModuleHostFixture.create([declaration], new Map([["notes-runtime", part]]));
    await host.activateAsync(settings.service, settings.processes);
    const session = host.tools.openSession("conversation-1", {});
    callAsync = () => session.callAsync("notes_search", {});
    outcomes.push(await callAsync());

    await host.deactivateAsync();
    session.end();

    Assert.areEqual(JSON.stringify([false, true]), JSON.stringify(outcomes.map(t => t.isFailure)));
    Assert.areEqual("The tool notes_search is not available while its module turns off.", outcomes[1]?.isFailure === true ? outcomes[1].message : null);
    Assert.areEqual(1, handler.calls.length);
  }

  @TestMethod
  public async deactivatesInReverseOrderAndWithdrawsEvenWhenAPartFails(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    const methods = new MethodRegistry();
    const log: string[] = [];
    const failure = new Error("The notes cannot be saved.");
    const diagnostics = new TextOutputFixture();
    const parts = new Map<string, IRuntimePart>([
      ["tasks-runtime", new RuntimePartFixture("tasks", log, t => t.registerMethod("tasks.list", { handleAsync: async () => [] }))],
      ["notes-runtime", new RuntimePartFixture("notes", log, t => t.registerMethod("notes.list", { handleAsync: async () => [] }), failure)]
    ]);
    const host = ModuleHostFixture.create([
      ModuleHostFixture.declare("tasks", [], "tasks-runtime", ["tasks.list"]),
      ModuleHostFixture.declare("notes", ["tasks"], "notes-runtime", ["notes.list"])
    ], parts, methods, diagnostics);
    await host.activateAsync(settings.service, settings.processes);

    const exception = await Assert.throwsAsync(() => host.deactivateAsync(), AggregateError);
    await host.deactivateAsync();

    Assert.areEqual("activate tasks,activate notes,deactivate notes,deactivate tasks", log.join(","));
    Assert.areEqual("One or more runtime parts failed to deactivate.", exception.message);
    Assert.areEqual<unknown>(failure, exception.errors[0]);
    Assert.isUndefined(methods.find(new QualifiedName("notes", "list")));
    Assert.isUndefined(methods.find(new QualifiedName("tasks", "list")));
    Assert.isTrue(diagnostics.text.startsWith("The module notes 0.0.1: Its runtime part failed to deactivate.\nError: The notes cannot be saved.\n"));
  }

  @TestMethod
  public async namesAModuleWhoseStopTakesLongAndSaysWhenItEndsWithoutCuttingIt(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    const log: string[] = [];
    const diagnostics = new TextOutputFixture();
    const stop = Promise.withResolvers<void>();
    const slow: IRuntimePart = { activateAsync: async () => undefined, deactivateAsync: () => stop.promise };
    const host = ModuleHostFixture.create([
      ModuleHostFixture.declare("tasks", [], "tasks-runtime"),
      ModuleHostFixture.declare("notes", ["tasks"], "notes-runtime")
    ], new Map<string, IRuntimePart>([["tasks-runtime", new RuntimePartFixture("tasks", log)], ["notes-runtime", slow]]),
    new MethodRegistry(), diagnostics, undefined, undefined, undefined, undefined, undefined, undefined, undefined, 20);
    await host.activateAsync(settings.service, settings.processes);

    const stopping = host.deactivateAsync();
    await WaitFixture.untilAsync(() => diagnostics.text.length > 0, 5_000);
    const waiting = `${diagnostics.text}${log.join()}`;
    stop.resolve();
    await stopping;

    Assert.areEqual("The module notes 0.0.1 is still stopping after 20 ms, and the runtime waits for it.\nactivate tasks", waiting);
    Assert.isTrue(/ms, and the runtime waits for it\.\nThe module notes 0\.0\.1 stopped after \d+ ms\.\n$/u.test(diagnostics.text), diagnostics.text);
    Assert.areEqual("activate tasks,deactivate tasks", log.join());
  }

  @TestMethod
  public async keepsAPartsFailureAndStopsTheOtherModulesWhenTheEndOfALongStopCannotBeWritten(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    const log: string[] = [];
    const diagnostics = new TextOutputFixture();
    const stop = Promise.withResolvers<void>();
    const slow: IRuntimePart = { activateAsync: async () => undefined, deactivateAsync: () => stop.promise };
    const host = ModuleHostFixture.create([
      ModuleHostFixture.declare("tasks", [], "tasks-runtime"),
      ModuleHostFixture.declare("notes", ["tasks"], "notes-runtime")
    ], new Map<string, IRuntimePart>([["tasks-runtime", new RuntimePartFixture("tasks", log)], ["notes-runtime", slow]]),
    new MethodRegistry(), diagnostics, undefined, undefined, undefined, undefined, undefined, undefined, undefined, 20);
    await host.activateAsync(settings.service, settings.processes);

    const stopping = Assert.throwsAsync(() => host.deactivateAsync(), AggregateError);
    await WaitFixture.untilAsync(() => diagnostics.text.length > 0, 5_000);
    let refused = 0;
    diagnostics.write = () => { throw new Error(`Line ${++refused} cannot be written.`); };
    stop.reject(new Error("The notes cannot be saved."));
    const exception = await stopping;

    Assert.areEqual("The notes cannot be saved.,Line 1 cannot be written.,Line 2 cannot be written.", exception.errors.map((t: Error) => t.message).join(","));
    Assert.areEqual("activate tasks,deactivate tasks", log.join());
  }

  @TestMethod
  @TestData(false, "unread")
  @TestData(true, "unread,The diagnostics cannot be written.")
  public async deactivatesTheOtherModulesWhenAPartsFailureCannotBeDescribedOrWritten(refusesWrites: boolean, kept: string): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    const log: string[] = [];
    const diagnostics = new TextOutputFixture();
    const parts = new Map<string, IRuntimePart>([
      ["tasks-runtime", new RuntimePartFixture("tasks", log)],
      ["notes-runtime", new RuntimePartFixture("notes", log, undefined, new UnreadableErrorFixture("unread"))]
    ]);
    const host = ModuleHostFixture.create([
      ModuleHostFixture.declare("tasks", [], "tasks-runtime"),
      ModuleHostFixture.declare("notes", ["tasks"], "notes-runtime")
    ], parts, new MethodRegistry(), diagnostics);
    await host.activateAsync(settings.service, settings.processes);
    if (refusesWrites)
      diagnostics.write = () => { throw new Error("The diagnostics cannot be written."); };

    const exception = await Assert.throwsAsync(() => host.deactivateAsync(), AggregateError);

    Assert.areEqual("activate tasks,activate notes,deactivate notes,deactivate tasks", log.join(","));
    Assert.areEqual(kept, exception.errors.map((t: Error) => t.message).join(","));
    Assert.areEqual(refusesWrites ? String.empty : "The module notes 0.0.1: Its runtime part failed to deactivate.\nan error the runtime cannot describe\n",
      diagnostics.text);
  }

  @TestMethod
  public async failsAModuleWhoseDatabaseCannotBeMigratedOrIsNewerWithoutActivatingIt(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    (await ModuleDatabase.openAsync(directory, "newer", [
      new Migration("create-items", ["CREATE TABLE items (name TEXT) STRICT"]),
      new Migration("create-tags", ["CREATE TABLE tags (name TEXT) STRICT"])
    ])).close();
    const log: string[] = [];
    const diagnostics = new TextOutputFixture();
    const parts = new Map<string, IRuntimePart>([
      ["broken-runtime", new RuntimePartFixture("broken", log, () => undefined, null, [new Migration("create-broken", ["INSERT INTO missing VALUES (1)"])])],
      ["newer-runtime", new RuntimePartFixture("newer", log, () => undefined, null, [new Migration("create-items", ["CREATE TABLE items (name TEXT) STRICT"])])]
    ]);
    const host = ModuleHostFixture.create([
      ModuleHostFixture.declare("broken", [], "broken-runtime"),
      ModuleHostFixture.declare("newer", [], "newer-runtime")
    ], parts, new MethodRegistry(), diagnostics, folder.path);

    await host.activateAsync(settings.service, settings.processes);

    Assert.areEqual(String.empty, log.join(","));
    Assert.areEqual(
      "broken Failed Its database could not be opened or migrated.," +
      "newer Failed Its database was written by a newer build or is not one this build recognizes.",
      ModuleHostTests.describe(host));
    Assert.isTrue(diagnostics.text.includes("The migration create-broken of the database of the module broken failed and was rolled back."));
    using kept = await ModuleDatabase.openAsync(directory, "newer", [
      new Migration("create-items", ["CREATE TABLE items (name TEXT) STRICT"]),
      new Migration("create-tags", ["CREATE TABLE tags (name TEXT) STRICT"])
    ]);
    Assert.areEqual("create-items,create-tags", kept.appliedMigrations.join(","));
  }

  @TestMethod
  public async saysThatADatabaseIsDamagedWhenAModuleCannotStartForIt(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const items = new Migration("create-items", ["CREATE TABLE items (name TEXT) STRICT"]);
    for (const id of ["cut", "page", "told", "other"])
      (await ModuleDatabase.openAsync(directory, id, [items])).close();
    await CorruptDatabaseFixture.cutToFirstPageAsync(directory.locateModuleDatabase("cut"));
    await CorruptDatabaseFixture.breakTableAsync(directory.locateModuleDatabase("page"), "items");
    await CorruptDatabaseFixture.breakTableAsync(directory.locateModuleDatabase("told"), "items");
    const read = (context: IRuntimePartContext): void => void context.database.readAll("SELECT name FROM items");
    const tell = (context: IRuntimePartContext): void => {
      try {
        read(context);
      }
      catch (error) {
        throw new ModuleActivationException("The items could not be read.", new ExceptionOptions(error));
      }
    };
    const fail = (): void => {
      throw new DatabaseDamagedException("Mail", path.join(folder.path, "mail.sqlite"), 11, "database disk image is malformed");
    };
    const parts = new Map<string, IRuntimePart>([
      ["cut-runtime", new RuntimePartFixture("cut", [], () => undefined, null, [items])],
      ["page-runtime", new RuntimePartFixture("page", [], read, null, [items])],
      ["told-runtime", new RuntimePartFixture("told", [], tell, null, [items])],
      ["other-runtime", new RuntimePartFixture("other", [], fail, null, [items])]
    ]);
    const diagnostics = new TextOutputFixture();
    const met: string[] = [];
    const host = ModuleHostFixture.create(["cut", "page", "told", "other"].map(t => ModuleHostFixture.declare(t, [], `${t}-runtime`)), parts, new MethodRegistry(),
      diagnostics, folder.path, undefined, undefined, undefined, undefined, undefined, (id, damage) => met.push(`${id} ${damage.errcode}`));

    await host.activateAsync(settings.service, settings.processes);

    Assert.areEqual("cut Failed cut's database is damaged.,page Failed page's database is damaged.,told Failed told's database is damaged.,"
      + "other Failed Its runtime part failed to activate.", ModuleHostTests.describe(host));
    Assert.areEqual("cut 11,page 11,told 11", met.join());
    Assert.isTrue(diagnostics.text.includes("database disk image is malformed"), diagnostics.text);
  }

  @TestMethod
  public async saysThatADatabaseIsDamagedAlsoWhenNobodyIsToldOfTheDamage(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const items = new Migration("create-items", ["CREATE TABLE items (name TEXT) STRICT"]);
    (await ModuleDatabase.openAsync(directory, "notes", [items])).close();
    await CorruptDatabaseFixture.cutToFirstPageAsync(directory.locateModuleDatabase("notes"));
    const parts = new Map<string, IRuntimePart>([["notes-runtime", new RuntimePartFixture("notes", [], () => undefined, null, [items])]]);
    const host = ModuleHostFixture.create([ModuleHostFixture.declare("notes", [], "notes-runtime")], parts, new MethodRegistry(), new TextOutputFixture(), folder.path);

    await host.activateAsync(settings.service, settings.processes);

    Assert.areEqual("notes Failed notes's database is damaged.", ModuleHostTests.describe(host));
  }

  @TestMethod
  public async namesNoBackupToRestoreWhenNobodyLooksForOne(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const items = new Migration("create-items", ["CREATE TABLE items (name TEXT) STRICT"]);
    (await ModuleDatabase.openAsync(directory, "notes", [items])).close();
    await CorruptDatabaseFixture.cutToFirstPageAsync(directory.locateModuleDatabase("notes"));
    const part = Object.assign(new RuntimePartFixture("notes", [], () => undefined, null, [items]), { settlesRestore: true });
    const host = ModuleHostFixture.create([ModuleHostFixture.declare("notes", [], "notes-runtime")], new Map<string, IRuntimePart>([["notes-runtime", part]]),
      new MethodRegistry(), new TextOutputFixture(), folder.path);

    await host.activateAsync(settings.service, settings.processes);

    Assert.areEqual("notes", [...host.restorableModuleIds].join());
    Assert.areEqual("null", host.report.modules.map(t => String(t.restorableFrom)).join());
  }

  @TestMethod
  public async quittingDuringVerificationStopsDiscoveryInsteadOfLeavingTheModuleBehind(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    using _clone = new FileCloneFixture(false);
    await fs.promises.mkdir(directory.logsFolder);
    const items = new Migration("create-items", ["CREATE TABLE items (name TEXT) STRICT"]);
    (await ModuleDatabase.openAsync(directory, "notes", [items])).close();
    const part = new RuntimePartFixture("notes", [], () => undefined, null, [items, new Migration("tags", ["CREATE TABLE tags (tag TEXT) STRICT"])]);
    const progress = new StartProgress(directory.startProgressFile);
    const host = ModuleHostFixture.create([ModuleHostFixture.declare("notes", [], "notes-runtime")], new Map([["notes-runtime", part]]),
      new MethodRegistry(), new TextOutputFixture(), folder.path, undefined, undefined, undefined, null, progress);
    const report = progress.report.bind(progress);
    const quit = mock.method(progress, "report", (activity: string = String.empty): void => {
      report(activity);
      if (activity.startsWith("verify ")) {
        const permit = `${directory.startProgressFile}.${activity.slice(7)}`;
        fs.renameSync(permit, `${permit}.quit`);
      }
    });
    try {
      const error = await Assert.throwsAsync(() => host.activateAsync(settings.service, settings.processes), Error);
      Assert.areEqual("The app quit while it was preparing the backup.", error.message);
    }
    finally {
      quit.mock.restore();
    }
  }

  @TestMethod
  public async saysHowMuchSpaceToFreeForAModuleWhoseBackupOrMigrationHasNoRoom(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const items = new Migration("create-items", ["CREATE TABLE items (name TEXT) STRICT"]);
    (await ModuleDatabase.openAsync(directory, "backup", [items])).close();
    const parts = new Map<string, IRuntimePart>([
      ["backup-runtime", new RuntimePartFixture("backup", [], () => undefined, null, [items, new Migration("create-tags", ["CREATE TABLE tags (name TEXT) STRICT"])])],
      ["full-runtime", new RuntimePartFixture("full", [], () => undefined, null, [items, new Migration("create-tags", ["PRAGMA max_page_count = 1", "CREATE TABLE tags (name TEXT) STRICT"])])]
    ]);
    const host = ModuleHostFixture.create([
      ModuleHostFixture.declare("backup", [], "backup-runtime"),
      ModuleHostFixture.declare("full", [], "full-runtime")
    ], parts, new MethodRegistry(), new TextOutputFixture(), folder.path);
    using _clone = new FileCloneFixture(false);
    const measuring = mock.method(fs.promises, "statfs", (): Promise<fs.StatsFs> =>
      Promise.resolve({ type: 0, bsize: 1_000, frsize: 1_000, blocks: 10, bfree: 3, bavail: 2, files: 10, ffree: 5 }));
    syncBuiltinESMExports();
    try {
      await host.activateAsync(settings.service, settings.processes);
    }
    finally {
      measuring.mock.restore();
      syncBuiltinESMExports();
    }

    const described = ModuleHostTests.describe(host);
    Assert.isTrue(described.includes(`backup Failed There wasn't enough disk space to back up the database, so nothing was changed. The drive with ${directory.backupsFolder} needs at least 1 MB free`), described);
    Assert.isTrue(described.includes("full Failed There wasn't enough disk space to update the database, and nothing was lost. The drive with "), described);
  }

  @TestMethod
  public async saysThatTheDiskIsFullForAModuleWhoseDatabaseCannotBeOpenedForIt(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const items = new Migration("create-items", ["CREATE TABLE items (name TEXT) STRICT"]);
    const parts = new Map<string, IRuntimePart>([["notes-runtime", new RuntimePartFixture("notes", [], () => undefined, null, [items])]]);
    const host = ModuleHostFixture.create([ModuleHostFixture.declare("notes", [], "notes-runtime")], parts, new MethodRegistry(), new TextOutputFixture(), folder.path);
    using _full = new FullDiskFixture(folder.path, 0);

    await host.activateAsync(settings.service, settings.processes);

    Assert.areEqual(`notes Failed The disk is full, so the database couldn't be opened. The drive with ${folder.path} needs at least 100 MB free, `
      + "and it has 0 MB now. Free up some space, then quit and open the app again.", ModuleHostTests.describe(host));
  }

  @TestMethod
  public async listsTheBackupsTheModulesDatabasesMadeWhenTheyOpenedAlsoWhenTheyFailed(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const items = new Migration("create-items", ["CREATE TABLE items (name TEXT) STRICT"]);
    for (const id of ["older", "broken", "refused"])
      (await ModuleDatabase.openAsync(directory, id, [items])).close();
    const tags = new Migration("create-tags", ["CREATE TABLE tags (name TEXT) STRICT"]);
    const failing = new Migration("create-items-again", ["CREATE TABLE items (name TEXT) STRICT"]);
    const parts = new Map<string, IRuntimePart>([
      ["older-runtime", new RuntimePartFixture("older", [], () => undefined, null, [items, tags])],
      ["broken-runtime", new RuntimePartFixture("broken", [], () => undefined, null, [items, failing])],
      ["refused-runtime", new RuntimePartFixture("refused", [], () => {
        throw new Error("activation failed");
      }, null, [items, tags])],
      ["fresh-runtime", new RuntimePartFixture("fresh", [], () => undefined, null, [items])],
      ["plain-runtime", new RuntimePartFixture("plain", [], () => undefined)]
    ]);
    const host = ModuleHostFixture.create(["older", "broken", "refused", "fresh", "plain"].map(t => ModuleHostFixture.declare(t, [], `${t}-runtime`)),
      parts, new MethodRegistry(), new TextOutputFixture(), folder.path);

    await host.activateAsync(settings.service, settings.processes);
    const backups = host.backups;
    const active = [...host.activeModuleIds].sort().join(",");
    const opened = [...host.openedDatabaseIds].sort().join(",");
    const failed = [...host.failedModuleIds].sort().join(",");
    await host.deactivateAsync();

    Assert.areEqual("fresh,older,plain", active);
    Assert.areEqual("fresh,older", opened);
    Assert.areEqual("broken,refused", failed);
    Assert.areEqual("broken,older,refused", backups.map(t => path.basename(t).split("-before-migration-2-")[0]).sort().join(","));
    Assert.isTrue(backups.every(t => path.dirname(t) === directory.backupsFolder && existsSync(t)), backups.join(","));
  }

  @TestMethod
  public async closesTheDatabaseOfAPartThatFailsToActivate(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const migrations = [new Migration("create-notes", ["CREATE TABLE notes (title TEXT NOT NULL) STRICT"])];
    const part = new RuntimePartFixture("notes", [], t => {
      t.database.run("INSERT INTO notes (title) VALUES (?)", "Plan");
      throw new Error("activation failed");
    }, null, migrations);
    const host = ModuleHostFixture.create([ModuleHostFixture.declare("notes", [], "notes-runtime")], new Map<string, IRuntimePart>([["notes-runtime", part]]),
      new MethodRegistry(), new TextOutputFixture(), folder.path);

    await host.activateAsync(settings.service, settings.processes);
    const database = part.context?.database;

    Assert.areEqual("Failed", host.report.modules[0]?.state);
    Assert.throws(() => database?.readAll("SELECT title FROM notes"), Error);
  }

  @TestMethod
  public async refusesAModulesReadsAndLetsGoOfItsDatabaseWhenItDeactivatesOrFailsToActivate(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const refused: Promise<ReadNotFinishedException>[] = [];
    const read = (context: IRuntimePartContext): void => {
      for (let i = 0; i < 2; i++)
        refused.push(Assert.throwsAsync(() => context.database.readAllAsync?.("SELECT id FROM notes") ?? Promise.resolve([]), ReadNotFinishedException));
    };
    const notes = new RuntimePartFixture("notes", [], undefined, null, [ModuleDatabaseFixture.NOTES]);
    const host = ModuleHostFixture.create([ModuleHostFixture.declare("failing", [], "failing-runtime"), ModuleHostFixture.declare("notes", [], "notes-runtime")],
      new Map<string, IRuntimePart>([
        ["failing-runtime", new RuntimePartFixture("failing", [], t => {
          read(t);
          throw new Error("activation failed");
        }, null, [ModuleDatabaseFixture.NOTES])],
        ["notes-runtime", notes]
      ]), new MethodRegistry(), new TextOutputFixture(), folder.path);

    await host.activateAsync(settings.service, settings.processes);
    await rename(directory.locateModuleDatabase("failing"), path.join(folder.path, "failing.sqlite"));
    if (!Object.isNull(notes.context))
      read(notes.context);
    await host.deactivateAsync();
    await rename(directory.locateModuleDatabase("notes"), path.join(folder.path, "notes.sqlite"));

    const files = (await Promise.all(refused)).map(t => path.basename(t.file)).join();
    Assert.areEqual("failing.sqlite,failing.sqlite,notes.sqlite,notes.sqlite", files);
  }

  @TestMethod
  public async givesPartsTheLogAndTheWorkAndEndsAModulesWorkWhenItDeactivatesOrFailsToActivate(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    const diagnostics = new TextOutputFixture();
    let changes = 0;
    const work = new WorkTracker(() => changes++);
    const signals: AbortSignal[] = [];
    const parts = new Map<string, IRuntimePart>([
      ["notes-runtime", new RuntimePartFixture("notes", [], t => {
        t.log.write(`Opened ${path.resolve("home", "person", "notes")}`);
        signals.push(t.beginWork("Saving the notes").signal);
      })],
      ["failing-runtime", new RuntimePartFixture("failing", [], t => {
        signals.push(t.beginWork("Starting up").signal);
        throw new Error("activation failed");
      })]
    ]);
    const host = ModuleHostFixture.create(
      [ModuleHostFixture.declare("notes", [], "notes-runtime"), ModuleHostFixture.declare("failing", [], "failing-runtime")],
      parts, new MethodRegistry(), diagnostics, path.resolve("noldova-desktop-data"), work);

    await host.activateAsync(settings.service, settings.processes);
    const active = work.descriptions.join(",");
    const failedAborted = signals[1]?.aborted === true;
    await host.deactivateAsync();

    Assert.areEqual("Saving the notes", active);
    Assert.isTrue(failedAborted);
    Assert.isTrue(signals[0]?.aborted === true);
    Assert.isTrue(work.isEmpty);
    Assert.areEqual(4, changes);
    Assert.isTrue(diagnostics.text.startsWith(`notes: Opened ${path.join("~", "notes")}\n`), diagnostics.text);
  }

  @TestMethod
  public async givesPartsAsksToStayAwakeWithNoTrackerGivenAndEndsThemWhenTheModuleDeactivates(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    const signals: AbortSignal[] = [];
    const parts = new Map<string, IRuntimePart>([["notes-runtime", new RuntimePartFixture("notes", [], t => {
      signals.push(t.keepAwake("Syncing the notes").signal);
    })]]);
    const host = ModuleHostFixture.create([ModuleHostFixture.declare("notes", [], "notes-runtime")], parts, new MethodRegistry(), new TextOutputFixture(),
      path.resolve("noldova-desktop-data"));

    await host.activateAsync(settings.service, settings.processes);
    const active = signals.map(t => t.aborted).join(",");
    await host.deactivateAsync();

    Assert.areEqual("false", active);
    Assert.areEqual("true", signals.map(t => t.aborted).join(","));
  }

  private static describe(host: ModuleHost): string {
    return host.report.modules.map(t => [t.id, t.state, t.cause, t.blockedBy].filter(u => !Object.isNull(u)).join(" ")).join(",");
  }
}

@TestClass
export class ModuleActivationCauseTests {
  @TestMethod
  public async showsThePartsOwnCauseAndLogsItWithTheError(): Promise<void> {
    await ModuleActivationCauseTests.verifyAsync(
      () => new ModuleActivationException("It runs on Windows and macOS.", { cause: new Error("No backend at /home/person/secret/backend.js") }),
      "It runs on Windows and macOS.",
      ["The module screen 0.0.1: It runs on Windows and macOS.\n", "No backend at /home/person/secret/backend.js"]);
  }

  @TestMethod
  public async keepsTheBasesCauseForAnErrorOfAnotherCopyWithTheSameName(): Promise<void> {
    await ModuleActivationCauseTests.verifyAsync(
      () => Object.assign(new Error("It runs at /home/person/secret/backend.js"), { name: "ModuleActivationException" }),
      "Its runtime part failed to activate.",
      ["The module screen 0.0.1: Its runtime part failed to activate.\n", "It runs at /home/person/secret/backend.js"]);
  }

  @TestMethod
  public async keepsTheBasesCauseWhenTheExceptionsMessageIsBlankOrNotTextOnceThrownAndGoesOnToTheModulesAfterIt(): Promise<void> {
    for (const message of [" ", 7])
      await ModuleActivationCauseTests.verifyAsync(
        () => Object.assign(new ModuleActivationException("It runs on Windows and macOS."), { message }),
        "Its runtime part failed to activate.",
        ["The module screen 0.0.1: Its runtime part failed to activate.\n"]);
  }

  private static async verifyAsync(error: () => Error, cause: string, logged: readonly string[]): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    const methods = new MethodRegistry();
    const diagnostics = new TextOutputFixture();
    const log: string[] = [];
    const parts = new Map<string, IRuntimePart | Error>([
      ["screen-runtime", new RuntimePartFixture("screen", log, t => {
        t.registerMethod("screen.run", { handleAsync: async () => null });
        throw error();
      })]
    ]);
    const host = ModuleHostFixture.create([
      ModuleHostFixture.declare("screen", [], "screen-runtime"),
      ModuleHostFixture.declare("pointer", ["screen"], null)
    ], parts, methods, diagnostics);

    await host.activateAsync(settings.service, settings.processes);
    await host.deactivateAsync();
    const written = diagnostics.text;

    Assert.areEqual(`screen Failed ${cause},pointer Blocked It depends on screen, which is not active. screen`, ModuleActivationCauseTests.describe(host));
    Assert.areEqual("activate screen", log.join(","));
    Assert.isTrue(logged.every(t => written.includes(t)), written);
  }

  private static describe(host: ModuleHost): string {
    return host.report.modules.map(t => [t.id, t.state, t.cause, t.blockedBy].filter(u => !Object.isNull(u)).join(" ")).join(",");
  }
}

@TestClass
export class ModuleNoldovaDesktopTests {
  @TestMethod
  @TestData("0.0.69", "Noldova Desktop 0.0.69")
  @TestData("0.1.0", "Noldova Desktop 0.1.0")
  @TestData(String.empty, "no Noldova Desktop version in its module declarations")
  public async failsAModuleOutsideTheNoldovaDesktopVersionsItAcceptsBeforeAnyOfItsCodeRunsAndBlocksThoseThatDependOnIt(noldovaDesktop: string, named: string): Promise<void> {
    const log: string[] = [];
    const diagnostics = new TextOutputFixture();
    const host = ModuleNoldovaDesktopTests.create(log, diagnostics, noldovaDesktop === String.empty ? null : noldovaDesktop);
    await using settings = await SettingsFixture.createAsync(host.settingDefinitions);

    await host.activateAsync(settings.service, settings.processes);

    Assert.areEqual(
      `clock Failed It accepts Noldova Desktop >=0.0.70 <0.1.0, but this app has ${named}.,notes Active,tasks Blocked It depends on clock, which is not active. clock`,
      ModuleNoldovaDesktopTests.describe(host));
    Assert.areEqual("activate notes", log.join(","));
    Assert.areEqual(`The module clock 0.0.1 doesn't start: It accepts Noldova Desktop >=0.0.70 <0.1.0, but this app has ${named}.\n`, diagnostics.text);
    await host.deactivateAsync();
  }

  @TestMethod
  @TestData("0.0.70")
  @TestData("0.0.99")
  public async runsAModuleWithinTheNoldovaDesktopVersionsItAccepts(noldovaDesktop: string): Promise<void> {
    const log: string[] = [];
    const host = ModuleNoldovaDesktopTests.create(log, new TextOutputFixture(), noldovaDesktop);
    await using settings = await SettingsFixture.createAsync(host.settingDefinitions);

    await host.activateAsync(settings.service, settings.processes);

    Assert.areEqual("clock Active,notes Active,tasks Active", ModuleNoldovaDesktopTests.describe(host));
    Assert.areEqual("activate clock,activate notes,activate tasks", log.join(","));
    await host.deactivateAsync();
  }

  private static create(log: string[], diagnostics: TextOutputFixture, noldovaDesktop: string | null): ModuleHost {
    return ModuleHostFixture.create([
      new ModuleDeclaration("clock", "0.0.1", "clock", "clock", new Map(), "clock-runtime", new Map([["methods", ["clock.run"]]]), [], null, [], null, false, new Map(), null, null, ">=0.0.70 <0.1.0"),
      ModuleHostFixture.declare("tasks", ["clock"], "tasks-runtime"),
      ModuleHostFixture.declare("notes", [], "notes-runtime")
    ], new Map<string, IRuntimePart>([
      ["clock-runtime", new RuntimePartFixture("clock", log)],
      ["tasks-runtime", new RuntimePartFixture("tasks", log)],
      ["notes-runtime", new RuntimePartFixture("notes", log)]
    ]), new MethodRegistry(), diagnostics, path.resolve("noldova-desktop-data"), new WorkTracker(() => undefined), new EventSinkFixture(), process.platform, noldovaDesktop);
  }

  private static describe(host: ModuleHost): string {
    return host.report.modules.map(t => [t.id, t.state, t.cause, t.blockedBy].filter(u => !Object.isNull(u)).join(" ")).join(",");
  }
}

@TestClass
export class ModulePlatformsTests {
  private static readonly SWITCH: string = "clock.enabled";

  @TestMethod
  public async startsNoPartOfAModuleOnAPlatformItDoesntNameAndOffersNoneOfItsSettings(): Promise<void> {
    const log: string[] = [];
    const host = ModulePlatformsTests.create(log, "linux");
    await using settings = await SettingsFixture.createAsync(host.settingDefinitions);

    await host.activateAsync(settings.service, settings.processes);

    Assert.areEqual(
      "clock Unavailable It doesn't run on Linux.,tasks Blocked It depends on clock, which doesn't run on Linux. clock,notes Active",
      ModulePlatformsTests.describe(host));
    Assert.areEqual("activate notes", log.join(","));
    Assert.areEqual("notes.mode", host.settingDefinitions.map(t => t.name.text).join(","));
    Assert.areEqual(
      "{\"id\":\"clock\",\"version\":\"0.0.1\",\"displayName\":\"clock\",\"description\":\"clock\",\"dependencies\":[],\"contributes\":{\"methods\":[\"clock.run\"],\"settings\":[\"clock.enabled\"]},\"state\":\"Unavailable\",\"cause\":\"It doesn't run on Linux.\"}",
      JSON.stringify(host.report.modules[0]?.toJson()));
    await host.deactivateAsync();
  }

  @TestMethod
  public async runsAModuleOnAPlatformItNamesWithItsSettings(): Promise<void> {
    const log: string[] = [];
    const host = ModulePlatformsTests.create(log, "darwin");
    await using settings = await SettingsFixture.createAsync(host.settingDefinitions);

    await host.activateAsync(settings.service, settings.processes);

    Assert.areEqual("clock Active clock.enabled,tasks Active,notes Active", ModulePlatformsTests.describe(host));
    Assert.areEqual("activate clock,activate tasks,activate notes", log.join(","));
    Assert.areEqual("clock.enabled,notes.mode", host.settingDefinitions.map(t => t.name.text).join(","));
    await host.deactivateAsync();
  }

  @TestMethod
  public saysThatAModuleLooksForNewerToolsOnlyOnAPlatformThatModuleRunsOn(): void {
    const read = ["darwin", "linux"].map(t => ModulePlatformsTests.create([], t).hasToolUpdates);

    Assert.areEqual("true,false", read.join(","));
    Assert.isFalse(ModuleHostFixture.create([ModuleHostFixture.declare("notes", [], null)], new Map()).hasToolUpdates);
  }

  @TestMethod
  public async saysThisPlatformOnAPlatformWithoutANameAndRunsAModuleThatNamesNone(): Promise<void> {
    const log: string[] = [];
    const host = ModulePlatformsTests.create(log, "freebsd");
    await using settings = await SettingsFixture.createAsync(host.settingDefinitions);

    await host.activateAsync(settings.service, settings.processes);

    Assert.areEqual(
      "clock Unavailable It doesn't run on this platform.,tasks Blocked It depends on clock, which doesn't run on this platform. clock,notes Active",
      ModulePlatformsTests.describe(host));
    await host.deactivateAsync();
  }

  @TestMethod
  public async keepsAStoredSwitchValueThroughARunWhereTheModuleIsUnavailableAndReadsItBackWhereItRuns(): Promise<void> {
    const log: string[] = [];
    const runs = ModulePlatformsTests.create(log, "darwin");
    await using settings = await SettingsFixture.createAsync(runs.settingDefinitions);
    const key = new SettingKey(QualifiedName.parse(ModulePlatformsTests.SWITCH));
    await settings.service.write(new SettingValue(key, false));
    const unavailable = ModulePlatformsTests.create(log, "linux");
    const unavailableSettings = new SettingsService(settings.database, unavailable.settingDefinitions, settings.diagnostics);
    const again = ModulePlatformsTests.create(log, "darwin");

    try {
      await unavailable.activateAsync(unavailableSettings, settings.processes);
      await unavailable.deactivateAsync();
      await again.activateAsync(new SettingsService(settings.database, again.settingDefinitions, settings.diagnostics), settings.processes);

      Assert.areEqual("clock Unavailable It doesn't run on Linux.", ModulePlatformsTests.describe(unavailable).split(",")[0]);
      Assert.areEqual("clock Off clock.enabled", ModulePlatformsTests.describe(again).split(",")[0]);
      Assert.areEqual(false, new SettingsService(settings.database, again.settingDefinitions, settings.diagnostics).read(key));
    }
    finally {
      await unavailable.deactivateAsync();
      await again.deactivateAsync();
    }
  }

  private static create(log: string[], platform: string): ModuleHost {
    return ModuleHostFixture.create([
      new ModuleDeclaration("clock", "0.0.1", "clock", "clock", new Map(), "clock-runtime", new Map([["methods", ["clock.run"]], ["settings", [ModulePlatformsTests.SWITCH]]]),
        [ModulePlatformsTests.define(ModulePlatformsTests.SWITCH)], null, [], null, false, new Map(), ModulePlatformsTests.SWITCH, ["windows", "macos"], null, new Map(), true),
      ModuleHostFixture.declare("tasks", ["clock"], "tasks-runtime"),
      new ModuleDeclaration("notes", "0.0.1", "notes", "notes", new Map(), "notes-runtime", new Map([["methods", ["notes.run"]], ["settings", ["notes.mode"]]]),
        [ModulePlatformsTests.define("notes.mode")], null, [], null, false, new Map([["clock", "0.0.1"]]))
    ], new Map<string, IRuntimePart>([
      ["clock-runtime", new RuntimePartFixture("clock", log)],
      ["tasks-runtime", new RuntimePartFixture("tasks", log)],
      ["notes-runtime", new RuntimePartFixture("notes", log)]
    ]), new MethodRegistry(), new TextOutputFixture(), path.resolve("noldova-desktop-data"), new WorkTracker(() => undefined), new EventSinkFixture(), platform);
  }

  private static define(name: string): SettingDefinition {
    return new SettingDefinition(QualifiedName.parse(name), "Setting", "A setting.", SettingType.boolean(), true, SettingLocality.Shared, [], "Page", "Group");
  }

  private static describe(host: ModuleHost): string {
    return host.report.modules.map(t => [t.id, t.state, t.cause, t.blockedBy, t.switchSetting].filter(u => !Object.isNull(u)).join(" ")).join(",");
  }
}

@TestClass
export class ModuleSwitchTests {
  private static readonly SWITCH: string = "clock.enabled";
  private static readonly READS: number = 500;

  @TestMethod
  public async startsAModuleWhoseSwitchIsFalseOffWithItsDependentsBlockedAndItsOptionalDependentsRunningWithoutIt(): Promise<void> {
    await using settings = await SettingsFixture.createAsync([ModuleSwitchTests.define(false)]);
    const log: string[] = [];
    const host = ModuleSwitchTests.create(log, []);

    await host.activateAsync(settings.service, settings.processes);

    Assert.areEqual(
      "clock Off clock.enabled,theme Active,tasks Blocked It depends on clock, which is off. clock,notes Active",
      ModuleSwitchTests.describe(host));
    Assert.areEqual("activate theme,activate notes", log.join(","));
    Assert.areEqual(
      "{\"id\":\"clock\",\"version\":\"0.0.1\",\"displayName\":\"clock\",\"description\":\"clock\",\"dependencies\":[],\"contributes\":{\"methods\":[\"clock.run\"],\"settings\":[\"clock.enabled\"]},\"state\":\"Off\",\"switchSetting\":\"clock.enabled\"}",
      JSON.stringify(host.report.modules[0]?.toJson()));
    await host.deactivateAsync();
  }

  @TestMethod
  public async turnsAModuleOffAfterItsDependentsAndOnBeforeThemWithoutRestartingAnyOtherModule(): Promise<void> {
    await using settings = await SettingsFixture.createAsync([ModuleSwitchTests.define(true)]);
    const log: string[] = [];
    const heard: string[] = [];
    const methods = new MethodRegistry();
    const events = new EventSinkFixture();
    const host = ModuleSwitchTests.create(log, heard, methods, events);
    await host.activateAsync(settings.service, settings.processes);
    log.splice(0);

    ModuleSwitchTests.write(settings, false);
    await host.switching;
    const off = ModuleSwitchTests.describe(host);
    const offLog = log.splice(0).join(",");
    const offMethods = ["clock.run", "tasks.run", "theme.run"].filter(t => !Object.isUndefined(methods.find(QualifiedName.parse(t)))).join(",");
    ModuleSwitchTests.write(settings, true);
    await host.switching;

    Assert.areEqual("clock Off clock.enabled,theme Active,tasks Blocked It depends on clock, which is off. clock,notes Active", off);
    Assert.areEqual("deactivate tasks,deactivate clock", offLog);
    Assert.areEqual("theme.run", offMethods);
    Assert.areEqual("activate clock,activate tasks", log.join(","));
    Assert.areEqual("clock Active clock.enabled,theme Active,tasks Active,notes Active", ModuleSwitchTests.describe(host));
    Assert.areEqual("clock false,clock true", heard.join(","));
    const changes = events.broadcasts.filter(t => t.name.text === "desktop.modulesChanged").map(t => ModuleStatusList.fromJson(t.payload).modules.map(u => u.state).join(" "));
    Assert.areEqual("Off Active Blocked Active,Active Active Active Active", changes.join(","));
    await host.deactivateAsync();
  }

  @TestMethod
  @TestData(false, "deactivate tasks,deactivate clock", "Off,Active,Blocked,Active")
  @TestData(true, "", "Active,Active,Active,Active")
  public async doesNothingUntilASwitchIsSavedAndNothingAtAllWhenItCantBe(isFailing: boolean, after: string, states: string): Promise<void> {
    using held = new HeldWriterFixture();
    await using settings = await SettingsFixture.createAsync([ModuleSwitchTests.define(true)]);
    const log: string[] = [];
    const host = ModuleSwitchTests.create(log, []);
    await host.activateAsync(settings.service, settings.processes);
    log.splice(0);
    held.hold();

    ModuleSwitchTests.write(settings, false);
    Assert.isTrue(await held.waitUntilHeldAsync());
    Assert.isTrue(await WaitFixture.isPendingAsync(host.switching));
    const during = log.join(",");
    if (isFailing)
      held.fail(1);
    held.release();
    await host.switching;

    Assert.areEqual("", during);
    Assert.areEqual(after, log.join(","));
    Assert.areEqual(states, host.report.modules.map(t => t.state).join(","));
    await host.deactivateAsync();
  }

  @TestMethod
  public async tellsItsListenersOnceASwitchHasBeenHandledUntilTheyStopListening(): Promise<void> {
    await using settings = await SettingsFixture.createAsync([ModuleSwitchTests.define(true)]);
    const host = ModuleSwitchTests.create([], [], new MethodRegistry(), new EventSinkFixture());
    const heard: string[] = [];
    const registration = host.onSwitched(() => heard.push(ModuleSwitchTests.describe(host).split(",", 1).join()));
    await host.activateAsync(settings.service, settings.processes);

    ModuleSwitchTests.write(settings, false);
    await host.switching;
    ModuleSwitchTests.write(settings, true);
    await host.switching;
    registration[Symbol.dispose]();
    ModuleSwitchTests.write(settings, false);
    await host.switching;

    Assert.areEqual("clock Off clock.enabled,clock Active clock.enabled", heard.join());
    await host.deactivateAsync();
  }

  @TestMethod
  public async migratesAModuleItTurnsOnOnlyAfterTheWorkThatHoldsTheBackupGuard(): Promise<void> {
    await using settings = await SettingsFixture.createAsync([ModuleSwitchTests.define(false)]);
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    const items = new Migration("create-items", ["CREATE TABLE items (name TEXT) STRICT"]);
    (await ModuleDatabase.openAsync(directory, "clock", [items])).close();
    const part = new RuntimePartFixture("clock", [], () => undefined, null, [items, new Migration("create-tags", ["CREATE TABLE tags (name TEXT) STRICT"])]);
    const host = ModuleHostFixture.create([ModuleSwitchTests.declare("clock", [], ModuleSwitchTests.SWITCH)], new Map<string, IRuntimePart>([["clock-runtime", part]]),
      new MethodRegistry(), new TextOutputFixture(), folder.path);
    await host.activateAsync(settings.service, settings.processes);

    const states: string[] = [];
    await host.runBetweenSwitchesAsync(async () => {
      const guard = await BackupGuard.holdAloneAsync(directory.backupsFolder);
      Assert.isNotNull(guard);
      ModuleSwitchTests.write(settings, true);
      for (let read = 0; read < ModuleSwitchTests.READS; read++)
        await readdir(directory.backupsFolder);
      states.push(ModuleSwitchTests.describe(host));
      guard.release();
    });
    await host.switching;

    Assert.areEqual("clock Off clock.enabled", states.join());
    Assert.areEqual("clock Active clock.enabled", ModuleSwitchTests.describe(host));
    Assert.areEqual(1, host.backups.length);
    await host.deactivateAsync();
  }

  @TestMethod
  public async handlesTheNextSwitchAfterWorkBetweenSwitchesFailed(): Promise<void> {
    await using settings = await SettingsFixture.createAsync([ModuleSwitchTests.define(true)]);
    const host = ModuleSwitchTests.create([], []);
    await host.activateAsync(settings.service, settings.processes);

    const failure = await Assert.throwsAsync(() => host.runBetweenSwitchesAsync(() => Promise.reject(new Error("refused"))), Error);
    ModuleSwitchTests.write(settings, false);
    await host.switching;

    Assert.areEqual("refused", failure.message);
    Assert.isTrue(ModuleSwitchTests.describe(host).startsWith("clock Off clock.enabled,"));
    await host.deactivateAsync();
  }

  @TestMethod
  public async endsTheLastingPseudoTerminalsOfTheModulesItTurnsOffButNotOfThoseItDeactivatesToStop(): Promise<void> {
    await using settings = await SettingsFixture.createAsync([ModuleSwitchTests.define(true)]);
    const host = ModuleSwitchTests.create([], [], new MethodRegistry(), new EventSinkFixture());
    await host.activateAsync(settings.service, settings.processes);
    const ended: string[] = [];
    settings.processes.endLastingOfAsync = async (moduleId: string): Promise<void> => {
      ended.push(moduleId);
    };

    ModuleSwitchTests.write(settings, false);
    await host.switching;
    const offEnded = [...ended].sort().join(",");
    const active = [...host.activeModuleIds].sort().join(",");
    await host.deactivateAsync();

    Assert.areEqual("clock,tasks", offEnded);
    Assert.areEqual("notes,theme", active);
    Assert.areEqual("clock,tasks", [...ended].sort().join(","));
  }

  @TestMethod
  public async leavesTheModulesAsTheyAreForAWriteOrResetThatKeepsItsState(): Promise<void> {
    await using settings = await SettingsFixture.createAsync([ModuleSwitchTests.define(true)]);
    const log: string[] = [];
    const events = new EventSinkFixture();
    const host = ModuleSwitchTests.create(log, [], new MethodRegistry(), events);
    await host.activateAsync(settings.service, settings.processes);
    log.splice(0);

    ModuleSwitchTests.write(settings, true);
    settings.service.reset(new SettingKey(QualifiedName.parse(ModuleSwitchTests.SWITCH)));
    await host.switching;

    Assert.areEqual(0, log.length);
    Assert.areEqual(0, events.broadcasts.filter(t => t.name.text === "desktop.modulesChanged").length);
    await host.deactivateAsync();
  }

  @TestMethod
  public async abortsAMethodCallInFlightToAModuleItTurnsOff(): Promise<void> {
    await using settings = await SettingsFixture.createAsync([ModuleSwitchTests.define(true)]);
    const methods = new MethodRegistry();
    const host = ModuleHostFixture.create([ModuleSwitchTests.declare("clock", [], ModuleSwitchTests.SWITCH)], new Map<string, IRuntimePart>([
      ["clock-runtime", new RuntimePartFixture("clock", [], t => t.registerMethod("clock.run", {
        handleAsync: u => new Promise(resolve => u.signal.addEventListener("abort", () => resolve("aborted")))
      }))]
    ]), methods);
    await host.activateAsync(settings.service, settings.processes);
    const caller = new AbortController();
    const call = methods.find(QualifiedName.parse("clock.run"))?.handleAsync(new RequestContext("test", null, caller.signal, 1));

    ModuleSwitchTests.write(settings, false);
    await host.switching;

    Assert.areEqual("aborted", await call);
    Assert.isFalse(caller.signal.aborted);
    await host.deactivateAsync();
  }

  @TestMethod
  public async leavesAModuleThatFailsToTurnOnFailedWithItsDependentsBlockedByIt(): Promise<void> {
    await using settings = await SettingsFixture.createAsync([ModuleSwitchTests.define(false)]);
    const log: string[] = [];
    const diagnostics = new TextOutputFixture();
    const host = ModuleHostFixture.create([
      ModuleSwitchTests.declare("clock", [], ModuleSwitchTests.SWITCH),
      ModuleHostFixture.declare("tasks", ["clock"], "tasks-runtime")
    ], new Map<string, IRuntimePart>([
      ["clock-runtime", new RuntimePartFixture("clock", log, () => {
        throw new Error("The clock could not start.");
      })],
      ["tasks-runtime", new RuntimePartFixture("tasks", log)]
    ]), new MethodRegistry(), diagnostics);
    await host.activateAsync(settings.service, settings.processes);

    ModuleSwitchTests.write(settings, true);
    await host.switching;

    Assert.areEqual(
      "clock Failed Its runtime part failed to activate. clock.enabled,tasks Blocked It depends on clock, which is not active. clock",
      ModuleSwitchTests.describe(host));
    Assert.areEqual("activate clock", log.join(","));
    Assert.isTrue(diagnostics.text.includes("The clock could not start."), diagnostics.text);
    await host.deactivateAsync();
  }

  @TestMethod
  public async keepsADependentBlockedWhileAnotherOfItsDependenciesIsNotActive(): Promise<void> {
    await using settings = await SettingsFixture.createAsync([ModuleSwitchTests.define(false)]);
    const log: string[] = [];
    const host = ModuleHostFixture.create([
      ModuleSwitchTests.declare("clock", [], ModuleSwitchTests.SWITCH),
      ModuleHostFixture.declare("tasks", ["clock", "calendar"], "tasks-runtime")
    ], new Map<string, IRuntimePart>([
      ["clock-runtime", new RuntimePartFixture("clock", log)],
      ["tasks-runtime", new RuntimePartFixture("tasks", log)]
    ]));
    await host.activateAsync(settings.service, settings.processes);

    ModuleSwitchTests.write(settings, true);
    await host.switching;

    Assert.areEqual("clock Active clock.enabled,tasks Blocked It depends on calendar, which is not active. calendar", ModuleSwitchTests.describe(host));
    Assert.areEqual("activate clock", log.join(","));
    await host.deactivateAsync();
  }

  @TestMethod
  public async turnsOffAModuleWhosePartFailsToStopAndBlocksAgainOnlyTheDependentsThatItsChainBlocked(): Promise<void> {
    await using settings = await SettingsFixture.createAsync([ModuleSwitchTests.define(true)]);
    const log: string[] = [];
    const diagnostics = new TextOutputFixture();
    const events = new EventSinkFixture();
    const host = ModuleHostFixture.create([
      ModuleSwitchTests.declare("clock", [], ModuleSwitchTests.SWITCH),
      ModuleHostFixture.declare("tasks", ["clock"], "tasks-runtime"),
      ModuleHostFixture.declare("notes", ["calendar", "clock"], "notes-runtime"),
      ModuleHostFixture.declare("alarm", ["tasks"], "alarm-runtime")
    ], new Map<string, IRuntimePart>([
      ["clock-runtime", new RuntimePartFixture("clock", log, () => undefined, new Error("The clock would not stop."))],
      ["tasks-runtime", new RuntimePartFixture("tasks", log, () => {
        throw new Error("The tasks could not start.");
      })],
      ["notes-runtime", new RuntimePartFixture("notes", log)],
      ["alarm-runtime", new RuntimePartFixture("alarm", log)]
    ]), new MethodRegistry(), diagnostics, path.resolve("noldova-desktop-data"), new WorkTracker(() => undefined), events);
    await host.activateAsync(settings.service, settings.processes);

    ModuleSwitchTests.write(settings, false);
    await host.switching;

    Assert.areEqual([
      "clock Off clock.enabled",
      "tasks Failed Its runtime part failed to activate.",
      "notes Blocked It depends on calendar, which is not active. calendar",
      "alarm Blocked It depends on tasks, which is not active. tasks"
    ].join(","), ModuleSwitchTests.describe(host));
    Assert.areEqual("activate clock,activate tasks,deactivate clock", log.join(","));
    Assert.isTrue(diagnostics.text.includes("It could not be turned off or on completely.") && diagnostics.text.includes("The clock would not stop."), diagnostics.text);
    Assert.areEqual(1, events.broadcasts.filter(t => t.name.text === "desktop.modulesChanged").length);
    await host.deactivateAsync();
  }

  @TestMethod
  public async settlesChangesInARowOnTheValueTheSettingEndsWithAndHearsNoneOnceDeactivated(): Promise<void> {
    await using settings = await SettingsFixture.createAsync([ModuleSwitchTests.define(true)]);
    const log: string[] = [];
    const host = ModuleSwitchTests.create(log, []);
    await host.activateAsync(settings.service, settings.processes);
    log.splice(0);

    ModuleSwitchTests.write(settings, false);
    ModuleSwitchTests.write(settings, true);
    await host.switching;
    const twice = log.splice(0).join(",");
    const settled = ModuleSwitchTests.describe(host);
    await host.deactivateAsync();
    log.splice(0);
    ModuleSwitchTests.write(settings, false);
    await host.switching;

    Assert.areEqual(String.empty, twice);
    Assert.areEqual(0, log.length);
    Assert.areEqual("clock Active clock.enabled,theme Active,tasks Active,notes Active", settled);
  }

  @TestMethod
  public async turnsAModuleOffWhoseSwitchChangesWhileTheModulesStartOnceTheyHaveStarted(): Promise<void> {
    await using settings = await SettingsFixture.createAsync([ModuleSwitchTests.define(true)]);
    const log: string[] = [];
    const host = ModuleHostFixture.create([
      ModuleSwitchTests.declare("clock", [], ModuleSwitchTests.SWITCH),
      ModuleHostFixture.declare("theme", [], "theme-runtime")
    ], new Map<string, IRuntimePart>([
      ["clock-runtime", new RuntimePartFixture("clock", log)],
      ["theme-runtime", new RuntimePartFixture("theme", log, () => ModuleSwitchTests.write(settings, false))]
    ]));

    await host.activateAsync(settings.service, settings.processes);
    await host.switching;

    Assert.areEqual("clock Off clock.enabled,theme Active", ModuleSwitchTests.describe(host));
    Assert.areEqual("activate clock,activate theme,deactivate clock", log.join(","));
    await host.deactivateAsync();
  }

  @TestMethod
  public refusesASwitchSettingThatIsNotItsOwnBooleanSharedSettingWithoutScopes(): void {
    const scoped = new SettingDefinition(QualifiedName.parse(ModuleSwitchTests.SWITCH), "Clock", "Turns the clock on.", SettingType.boolean(), true, SettingLocality.Shared,
      [QualifiedName.parse("clock.workspace")], "Clock", "Clock");
    const cases: readonly (readonly SettingDefinition[])[] = [
      [],
      [new SettingDefinition(QualifiedName.parse(ModuleSwitchTests.SWITCH), "Clock", "Turns the clock on.", SettingType.boolean(), true, SettingLocality.Device, [], "Clock", "Clock")],
      [scoped]
    ];

    for (const definitions of cases)
      Assert.areEqual("switchSetting", Assert.throws(() => new ModuleDeclaration("clock", "0.0.1", "clock", "clock", new Map(), null,
        new Map([["settings", definitions.map(t => t.name.text)]]), definitions, null, [], null, false, new Map(), ModuleSwitchTests.SWITCH), ArgumentException).parameterName);
  }

  private static create(log: string[], heard: string[], methods: MethodRegistry = new MethodRegistry(), events: EventSinkFixture = new EventSinkFixture()): ModuleHost {
    return ModuleHostFixture.create([
      ModuleSwitchTests.declare("clock", [], ModuleSwitchTests.SWITCH),
      ModuleHostFixture.declare("theme", [], "theme-runtime"),
      ModuleHostFixture.declare("tasks", ["clock"], "tasks-runtime"),
      new ModuleDeclaration("notes", "0.0.1", "notes", "notes", new Map(), "notes-runtime", new Map([["methods", ["notes.run"]]]), [], null, [], null, false,
        new Map([["clock", "0.0.1"]]))
    ], new Map<string, IRuntimePart>([
      ["clock-runtime", new RuntimePartFixture("clock", log, t => t.registerMethod("clock.run", { handleAsync: async () => null }))],
      ["theme-runtime", new RuntimePartFixture("theme", log, t => t.registerMethod("theme.run", { handleAsync: async () => null }))],
      ["tasks-runtime", new RuntimePartFixture("tasks", log, t => t.registerMethod("tasks.run", { handleAsync: async () => null }))],
      ["notes-runtime", new RuntimePartFixture("notes", log, t => {
        t.onDependencyChanged((moduleId, isActive) => heard.push(`${moduleId} ${isActive}`));
      })]
    ]), methods, new TextOutputFixture(), path.resolve("noldova-desktop-data"), new WorkTracker(() => undefined), events);
  }

  private static declare(id: string, dependencies: readonly string[], switchSetting: string): ModuleDeclaration {
    return new ModuleDeclaration(id, "0.0.1", id, id, new Map(dependencies.map(t => [t, "0.0.1"])), `${id}-runtime`,
      new Map([["methods", [`${id}.run`]], ["settings", [switchSetting]]]), [ModuleSwitchTests.define(true)], null, [], null, false, new Map(), switchSetting);
  }

  private static define(defaultValue: boolean): SettingDefinition {
    return new SettingDefinition(QualifiedName.parse(ModuleSwitchTests.SWITCH), "Clock", "Turns the clock on.", SettingType.boolean(), defaultValue, SettingLocality.Shared, [],
      "Clock", "Clock");
  }

  private static write(settings: SettingsFixture, value: boolean): void {
    settings.service.write(new SettingValue(new SettingKey(QualifiedName.parse(ModuleSwitchTests.SWITCH)), value));
  }

  private static describe(host: ModuleHost): string {
    return host.report.modules.map(t => [t.id, t.state, t.cause, t.blockedBy, t.switchSetting].filter(u => !Object.isNull(u)).join(" ")).join(",");
  }
}
