/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import fs, { mkdir, readdir, rename, symlink, utimes, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import path from "node:path";
import { mock } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import {
  BuildIdentity, Failure, FailureCode, PreShellData, QualifiedName, SettingDefinition, SettingLocality, SettingsQuery, SettingsSnapshot, SettingType, ShellMethods, StopPolicy
} from "@noldova/desktop.protocol";
import {
  AppImageCopyUnavailableException,
  AttachOptions,
  BuildMismatchException,
  ConnectionRefusedException,
  DataDirectory,
  EndpointRefusedException,
  type IMethodHandler,
  type IProcessStarter,
  type IRuntimeClientListener,
  KeyFolderNotPrivateException,
  LaunchLimitReachedException,
  LaunchSettings,
  LaunchSpaceException,
  LaunchStartFailedException,
  LaunchTimedOutException,
  MainProcessRefusedAgainException,
  MethodFailureException,
  MoveAsideRefusedException,
  NoRuntimeException,
  OwnershipLock,
  PeerAccountException,
  PreShellDataFoundException,
  ProcessPresence,
  Refusal,
  type RequestContext,
  RuntimeBuild,
  RuntimeClient,
  RuntimeEntry,
  RuntimeExitedException,
  RuntimeHandoverException,
  RuntimeHost,
  RuntimeLauncher,
  RuntimeOptions,
  ServerSettings,
  ShellDatabase,
  ShellMigrations,
  StartExplanation,
  StartProgress,
  StopRefusedException,
  StopTimedOutException,
  UpdateBarrierStatus,
  UpdateInProgressException,
  WorkInProgressException
} from "@noldova/desktop.runtime";

import { BroadcastChannelFixture } from "../../fixtures/broadcast-channel.fixture.js";
import { ClientListenerFixture } from "../../fixtures/client-listener.fixture.js";
import { ErrorCodeFixture } from "../../fixtures/error-code.fixture.js";
import { RejoiningStarterFixture } from "../../fixtures/rejoining-starter.fixture.js";
import { FakeRuntimeFixture } from "../../fixtures/fake-runtime.fixture.js";
import { FileReadsFixture } from "../../fixtures/file-reads.fixture.js";
import { FinishedStarterFixture } from "../../fixtures/finished-starter.fixture.js";
import { FullDiskFixture } from "../../fixtures/full-disk.fixture.js";
import { HeldOpenFixture } from "../../fixtures/held-open.fixture.js";
import { HeldRenameFixture } from "../../fixtures/held-rename.fixture.js";
import { LocalEndpointFixture } from "../../fixtures/local-endpoint.fixture.js";
import { PassedWaitsFixture } from "../../fixtures/passed-waits.fixture.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";
import { RenameRetryFixture } from "../../fixtures/rename-retry.fixture.js";
import { RuntimeBuildFixture } from "../../fixtures/runtime-build.fixture.js";
import { RuntimeHostFixture } from "../../fixtures/runtime-host.fixture.js";
import { RuntimeLaunchFixture } from "../../fixtures/runtime-launch.fixture.js";
import { RuntimeServerFixture } from "../../fixtures/runtime-server.fixture.js";
import { ScriptedStarterFixture } from "../../fixtures/scripted-starter.fixture.js";
import { SocketFolderFixture } from "../../fixtures/socket-folder.fixture.js";
import { HandshakeClosedException } from "../../../src/exceptions/handshake-closed.exception.js";
import { RuntimeUnreachableException } from "../../../src/exceptions/runtime-unreachable.exception.js";
import { KeyFolderRefusal } from "../../../src/models/key-folder-refusal.js";
import { LeftoverRuntimeEnder } from "../../../src/services/client/leftover-runtime-ender.js";
import { KeyFolder } from "../../../src/services/discovery/key-folder.js";
import { OwnEndpoint } from "../../../src/services/client/own-endpoint.js";
import { DiscoveryReader } from "../../../src/services/discovery/discovery.reader.js";
import { PeerAccountCheck } from "../../../src/services/endpoint/peer-account-check.js";
import { FolderWatch } from "../../../src/services/files/folder-watch.js";
import { StartActivity } from "../../../src/models/start-activity.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";
import { UpdateBarrierFixture } from "../../fixtures/update-barrier.fixture.js";
import { WaitFixture } from "../../fixtures/wait.fixture.js";
import { WatchPatchFixture } from "../../fixtures/watch-patch.fixture.js";

@TestClass
export class RuntimeLauncherTests {
  private static async recordFirstUseAsync(root: string, run: () => Promise<unknown>): Promise<readonly string[]> {
    const modes: string[] = [];
    const open = FolderWatch.open;
    const opening = mock.method(FolderWatch, "open", (...values: Parameters<typeof open>) => {
      modes.push(existsSync(root) ? (statSync(root).mode & 0o777).toString(8) : "missing");
      return open.apply(FolderWatch, values);
    });
    try {
      await run();
      return modes;
    }
    finally {
      opening.mock.restore();
    }
  }

  private static readonly WATCHED: string = "linux";
  private static readonly MAC: string = "darwin";
  private static readonly PROBE_COUNT: QualifiedName = new QualifiedName("probe", "count");
  private static readonly PROBE_PART: string = [
    "import { Migration } from \"@noldova/desktop.runtime\";",
    "export class RuntimePart {",
    "  migrations = [new Migration(\"create-entries\", [\"CREATE TABLE entries (value TEXT NOT NULL) STRICT\"])];",
    "  async activateAsync(context) {",
    "    const database = context.database;",
    "    context.registerMethod(\"probe.count\", { handleAsync: async () => {",
    "      database.run(\"INSERT INTO entries (value) VALUES ('entry')\");",
    "      return { entries: database.readAll(\"SELECT value FROM entries\").length };",
    "    } });",
    "  }",
    "  async deactivateAsync() {}",
    "}"
  ].join("\n");
  private static readonly PROBE_COMPLAIN: QualifiedName = new QualifiedName("probe", "complain");
  private static readonly COMPLAINT: string = "The probe complained after the launcher reached its runtime.";
  private static readonly COMPLAINING_PART: string = [
    "export class RuntimePart {",
    "  async activateAsync(context) {",
    "    context.registerMethod(\"probe.complain\", { handleAsync: async request => {",
    `      console.error(request.payload?.size > 0 ? "x ".repeat(request.payload.size / 2) : ${JSON.stringify(RuntimeLauncherTests.COMPLAINT)});`,
    "      return null;",
    "    } });",
    "  }",
    "  async deactivateAsync() {}",
    "}"
  ].join("\n");
  @TestMethod
  public async startsTheRuntimeItselfWithNoShellOnLinuxOutsideAnAppImage(): Promise<void> {
    await using launch = await RuntimeLaunchFixture.createAsync();
    const settings = launch.createSettings();
    const linux = new LaunchSettings(settings.dataDirectory, settings.executablePath, settings.entryPath, {}, "linux");
    const started: string[] = [];
    const starter: IProcessStarter = {
      startAsync: (executable, launchArguments) => {
        started.push([executable, launchArguments[0]].join("|"));
        return Promise.reject(new LaunchStartFailedException(executable));
      }
    };

    await Assert.throwsAsync(() => UpdateBarrierFixture.createLauncher(linux, RuntimeBuild.identity, starter).attachAsync("main", new ClientListenerFixture()), LaunchStartFailedException);

    Assert.areEqual(`${settings.executablePath}|${settings.entryPath}`, started[0]);
  }

  @TestMethod
  public async startsTheRuntimeFromItsOwnExtractionOfAnUnmountedAppImageOnLinux(): Promise<void> {
    await using launch = await RuntimeLaunchFixture.createAsync();
    await using temporary = await TemporaryFolderFixture.createAsync();
    const settings = launch.createSettings();
    const environment = { APPIMAGE: "/home/person/Noldova Desktop Sample.AppImage", APPDIR: "/tmp/.mount_AbCdEf", TMPDIR: temporary.path };
    const linux = new LaunchSettings(settings.dataDirectory, "/tmp/.mount_AbCdEf/noldova-desktop", settings.entryPath, environment, "linux");
    const started: string[] = [];
    const starter: IProcessStarter = {
      startAsync: executable => {
        started.push(executable);
        return Promise.reject(new LaunchStartFailedException(executable));
      }
    };

    const exception = await Assert.throwsAsync(
      () => UpdateBarrierFixture.createLauncher(linux, RuntimeBuild.identity, starter).attachAsync("main", new ClientListenerFixture()), AppImageCopyUnavailableException);

    Assert.areEqual("/home/person/Noldova Desktop Sample.AppImage could be neither mounted nor extracted, so the runtime cannot start.", exception.message);
    Assert.areEqual(0, started.length);
    Assert.areEqual(String.empty, (await readdir(temporary.path)).join(","));
  }

  @TestMethod
  public async marksTheWaitingLauncherBeforeStartingAndClearsTheRecordOnFailure(): Promise<void> {
    await using launch = await RuntimeLaunchFixture.createAsync();
    const failure = new Error("The process could not start.");
    const start = mock.method(launch.starter, "startAsync", async (_executable: string, _arguments: readonly string[], _environment: NodeJS.ProcessEnv, errorFile: string) => {
      Assert.areEqual(String(process.pid), await fs.readFile(errorFile + ".waiting", "utf8"));
      throw failure;
    });
    try {
      const launcher = UpdateBarrierFixture.createLauncher(launch.createSettings(), RuntimeBuild.identity, launch.starter);
      const error = await Assert.throwsAsync(() => launcher.attachAsync("main", new ClientListenerFixture()), Error);

      Assert.areEqual(failure.message, error.message);
      Assert.areEqual(String.empty, (await readdir(launch.dataDirectory.logsFolder)).join(","));
    }
    finally {
      start.mock.restore();
    }
  }

  @TestMethod
  public closesTheDataFolderBeforeItsFirstUseAlsoWhenARuntimeRuns(): Promise<void> {
    return RuntimeLauncherTests.runWithFakeAsync(async fake => {
      const { root } = fake.dataDirectory;
      chmodSync(root, 0o755);
      const modes = await RuntimeLauncherTests.recordFirstUseAsync(root, async () => {
        const client = await UpdateBarrierFixture.createLauncher(fake.createSettings(), RuntimeServerFixture.IDENTITY).attachAsync("main", new ClientListenerFixture());
        client.close();
      });

      Assert.areEqual(process.platform === "win32" ? "666" : "700", modes.join());
    });
  }

  @TestMethod
  public async makesTheDataFolderClosedBeforeItsFirstUseAndNoneWhenToldNotToStart(): Promise<void> {
    await using launch = await RuntimeLaunchFixture.createAsync();
    const { root } = launch.dataDirectory;
    const start = mock.method(launch.starter, "startAsync", () => Promise.reject(new Error("The process could not start.")));
    try {
      const launcher = UpdateBarrierFixture.createLauncher(launch.createSettings(), RuntimeBuild.identity, launch.starter);

      const unstarted = await RuntimeLauncherTests.recordFirstUseAsync(root, () => Assert.throwsAsync(
        () => launcher.attachAsync("cli", new ClientListenerFixture(), StopPolicy.IfIdle, new AttachOptions(false)), NoRuntimeException));
      const isMadeUnstarted = existsSync(root);
      const started = await RuntimeLauncherTests.recordFirstUseAsync(root, () => Assert.throwsAsync(() => launcher.attachAsync("main", new ClientListenerFixture()), Error));

      Assert.areEqual("missing", unstarted.join());
      Assert.isFalse(isMadeUnstarted);
      Assert.areEqual(process.platform === "win32" ? "missing" : "700", started.join());
    }
    finally {
      start.mock.restore();
    }
  }

  @TestMethod
  public async saysThatTheDiskIsFullWhenItCannotWriteBeforeTheStart(): Promise<void> {
    await using launch = await RuntimeLaunchFixture.createAsync();
    await mkdir(launch.dataDirectory.logsFolder, { recursive: true });
    using _full = new FullDiskFixture(launch.dataDirectory.root, 1_700_000);
    const log: string[] = [];
    const launcher = UpdateBarrierFixture.createLauncher(launch.createSettings(), RuntimeBuild.identity, launch.starter, t => log.push(t));

    const exception = await Assert.throwsAsync(() => launcher.attachAsync("main", new ClientListenerFixture()), LaunchSpaceException);

    Assert.areEqual([launch.dataDirectory.root, 101_700_000, 1_700_000].join(), [exception.folder, exception.neededBytes, exception.freeBytes].join());
    Assert.areEqual("ENOSPC: the write was refused", exception.cause instanceof Error ? exception.cause.message : null);
    Assert.areEqual("The runtime could not start, and the data directory's disk is full: Error: ENOSPC: the write was refused", log.join());
  }

  @TestMethod
  @TestData("with a reason", "process.stderr.write('unable to open database file'); process.exitCode = 1;")
  @TestData("without a reason", "process.exitCode = 1;")
  public async saysThatTheDiskIsFullWhenTheRuntimeItStartedExitedForIt(name: string, script: string): Promise<void> {
    await using launch = await RuntimeLaunchFixture.createAsync();
    const scripted = new ScriptedStarterFixture(script);
    const disks: FullDiskFixture[] = [];
    const starter: IProcessStarter = {
      startAsync: (executable, launchArguments, environment, errorFile) => {
        disks.push(new FullDiskFixture(launch.dataDirectory.root, 0));
        return scripted.startAsync(executable, launchArguments, environment, errorFile);
      }
    };
    try {
      const launcher = UpdateBarrierFixture.createLauncher(launch.createSettings(), RuntimeBuild.identity, starter);

      const exception = await Assert.throwsAsync(() => launcher.attachAsync("main", new ClientListenerFixture()), LaunchSpaceException);

      Assert.areEqual([launch.dataDirectory.root, 100_000_000, 0].join(), [exception.folder, exception.neededBytes, exception.freeBytes].join(), name);
      Assert.areEqual(String.empty, (await readdir(launch.dataDirectory.logsFolder)).join(), name);
    }
    finally {
      for (const disk of disks)
        disk[Symbol.dispose]();
    }
  }

  @TestMethod
  public async startsARuntimeAndStopsItOnRequest(): Promise<void> {
    await using launch = await RuntimeLaunchFixture.createAsync();
    const client = await UpdateBarrierFixture.createLauncher(launch.createSettings(), RuntimeBuild.identity, launch.starter).attachAsync("main", new ClientListenerFixture());
    const processId = await launch.readProcessIdAsync();

    const response = await client.stopAsync(StopPolicy.IfIdle);

    Assert.isNull(client.handover);
    Assert.isFalse(response.hasFailed, "the runtime accepts the stop");
    Assert.isTrue(await RuntimeLaunchFixture.waitForExitAsync(processId), "the runtime process exits");
    Assert.isFalse(OwnershipLock.isOwned(launch.dataDirectory), "the stopped runtime releases its data directory");
    Assert.isFalse(existsSync(launch.dataDirectory.discoveryFile), "the stopped runtime leaves no discovery file");
    Assert.areEqual("runtime.errors.log,runtime.log", (await readdir(launch.dataDirectory.logsFolder)).sort().join(","), "the start log is kept as the runtime's errors once attached");
  }

  @TestMethod
  public async startsARuntimeThatJoinsItsInstallation(): Promise<void> {
    await using launch = await RuntimeLaunchFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const installation = UpdateBarrierFixture.open(folder.path);
    const client = await new RuntimeLauncher(launch.createSettings(), RuntimeBuild.identity, installation, () => undefined, launch.starter).attachAsync("main", new ClientListenerFixture());

    const recorded = await readdir(installation.recordFolder);
    await client.stopAsync(StopPolicy.IfIdle);

    Assert.areEqual(1, recorded.length);
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  public async startsAndConnectsToNothingWhenItsKeyFolderIsNoFolderOfItsOwn(): Promise<void> {
    await RuntimeLauncherTests.runWithFakeAsync(async fake => {
      const starter = new ScriptedStarterFixture(String.empty);
      const folder = fake.dataDirectory.discoveryFolder;
      await rename(folder, `${folder}-moved`);
      await symlink(`${folder}-moved`, folder);
      const launcher = UpdateBarrierFixture.createLauncher(fake.createSettings(), RuntimeServerFixture.IDENTITY, starter);

      await Assert.throwsAsync(() => launcher.attachAsync("main", new ClientListenerFixture()), KeyFolderNotPrivateException);
      await Assert.throwsAsync(() => launcher.attachAsync("cli", new ClientListenerFixture(), StopPolicy.IfIdle, new AttachOptions(false)), KeyFolderNotPrivateException);

      Assert.areEqual(0, starter.processIds.length);
      Assert.areEqual(0, fake.server.acceptedSockets.length);
    });
  }

  @TestMethod
  public async startsAndConnectsToNothingWhenTheCheckOfItsKeyFolderRefuses(): Promise<void> {
    await RuntimeLauncherTests.runWithFakeAsync(async fake => {
      const starter = new ScriptedStarterFixture(String.empty);
      const refusal = new KeyFolderNotPrivateException(fake.dataDirectory.root, "its rights stayed 777", false);
      const checking = mock.method(KeyFolder, "requirePrivateAsync", () => Promise.reject(refusal));
      try {
        const launcher = UpdateBarrierFixture.createLauncher(fake.createSettings(), RuntimeServerFixture.IDENTITY, starter);

        Assert.areEqual(refusal, await Assert.throwsAsync(() => launcher.attachAsync("main", new ClientListenerFixture()), KeyFolderNotPrivateException));
      }
      finally {
        checking.mock.restore();
      }

      Assert.areEqual(0, starter.processIds.length);
      Assert.areEqual(0, fake.server.acceptedSockets.length);
    });
  }

  @TestMethod
  public async readsTheRefusalARuntimeItStartedWrote(): Promise<void> {
    await using launch = await RuntimeLaunchFixture.createAsync();
    const refusal = new KeyFolderNotPrivateException(launch.dataDirectory.discoveryFolder, "it belongs to another user", true);
    const starter = await FinishedStarterFixture.prepareAsync(0, KeyFolderRefusal.format(refusal));

    const refused = await Assert.throwsAsync(() => UpdateBarrierFixture.createLauncher(launch.createSettings(), RuntimeBuild.identity, starter).attachAsync("main", new ClientListenerFixture()),
      KeyFolderNotPrivateException);

    Assert.areEqual(JSON.stringify([refusal.message, refusal.folder, refusal.reason, true]), JSON.stringify([refused.message, refused.folder, refused.reason, refused.isOfAnotherAccount]));
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  public async keepsTheRefusalOfARuntimeWhoseOwnCheckOfTheKeyFolderFails(): Promise<void> {
    await using launch = await RuntimeLaunchFixture.createAsync();
    const folder = launch.dataDirectory.discoveryFolder;
    const starter: IProcessStarter = {
      startAsync: async (executable, launchArguments, environment, errorFile) => {
        await rename(folder, `${folder}-moved`);
        await symlink(`${folder}-moved`, folder);
        return await launch.starter.startAsync(executable, launchArguments, environment, errorFile);
      }
    };

    const refused = await Assert.throwsAsync(() => UpdateBarrierFixture.createLauncher(launch.createSettings(), RuntimeBuild.identity, starter).attachAsync("main", new ClientListenerFixture()),
      KeyFolderNotPrivateException);

    Assert.areEqual(launch.dataDirectory.root, refused.folder);
    Assert.isFalse(refused.isOfAnotherAccount);
    Assert.isTrue(refused.reason.startsWith("Error: E"), refused.reason);
    Assert.isFalse(existsSync(launch.dataDirectory.shellDatabase));
  }

  @TestMethod
  public async startsNoRuntimeWhileAnUpdateHoldsItsInstallation(): Promise<void> {
    await using launch = await RuntimeLaunchFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const installation = UpdateBarrierFixture.open(folder.path);
    await UpdateBarrierFixture.holdAsync(installation);

    const exception = await Assert.throwsAsync(
      () => new RuntimeLauncher(launch.createSettings(), RuntimeBuild.identity, installation, () => undefined, launch.starter).attachAsync("main", new ClientListenerFixture()),
      UpdateInProgressException);

    Assert.areEqual(UpdateBarrierStatus.Held, exception.status);
    Assert.isFalse(existsSync(launch.dataDirectory.discoveryFile));
    Assert.isFalse(existsSync(installation.recordFolder));
  }

  @TestMethod
  public async reportsAnUpdateWhenTheRuntimeItStartedExitsForABarrierThatAppearedMeanwhile(): Promise<void> {
    await using launch = await RuntimeLaunchFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const installation = UpdateBarrierFixture.open(folder.path);
    const starter: IProcessStarter = {
      startAsync: async (executable, launchArguments, environment, errorFile) => {
        await UpdateBarrierFixture.holdAsync(installation);
        return await launch.starter.startAsync(executable, launchArguments, environment, errorFile);
      }
    };

    const exception = await Assert.throwsAsync(
      () => new RuntimeLauncher(launch.createSettings(), RuntimeBuild.identity, installation, () => undefined, starter).attachAsync("main", new ClientListenerFixture()),
      UpdateInProgressException);

    Assert.areEqual(UpdateBarrierStatus.Held, exception.status);
    Assert.isFalse(existsSync(launch.dataDirectory.discoveryFile));
    Assert.areEqual(1, (await readdir(installation.recordFolder)).length);
  }

  @TestMethod
  public async reportsTheExitWhenTheBarrierCannotBeReadOnceTheRuntimeItStartedHasExited(): Promise<void> {
    await using launch = await RuntimeLaunchFixture.createAsync();
    await using folder = await TemporaryFolderFixture.createAsync();
    const installation = UpdateBarrierFixture.open(folder.path);
    const starter: IProcessStarter = {
      startAsync: async (executable, launchArguments, environment, errorFile) => {
        await mkdir(installation.barrierFile, { recursive: true });
        return await launch.starter.startAsync(executable, launchArguments, environment, errorFile);
      }
    };

    const exception = await Assert.throwsAsync(
      () => new RuntimeLauncher(launch.createSettings(), RuntimeBuild.identity, installation, () => undefined, starter).attachAsync("main", new ClientListenerFixture()),
      RuntimeExitedException);

    Assert.isTrue(exception.message.includes("EISDIR"), exception.message);
    Assert.isFalse(existsSync(launch.dataDirectory.discoveryFile));
  }

  @TestMethod
  public async clientsStartingTogetherShareOneRuntime(): Promise<void> {
    await using launch = await RuntimeLaunchFixture.createAsync();
    const launchers = [1, 2, 3].map(() => UpdateBarrierFixture.createLauncher(launch.createSettings(1_000), RuntimeBuild.identity, launch.starter));

    const clients = await Promise.all(launchers.map((t, index) => t.attachAsync(`client${index}`, new ClientListenerFixture())));
    const processId = await launch.readProcessIdAsync();
    const listener = new ClientListenerFixture();
    const late = await UpdateBarrierFixture.createLauncher(launch.createSettings(), RuntimeBuild.identity, launch.starter).attachAsync("late", listener);

    Assert.areEqual(3, clients.filter(t => t.isConnected).length);
    Assert.areEqual(processId, await launch.readProcessIdAsync());
    Assert.isFalse((await late.stopAsync(StopPolicy.IfIdle)).hasFailed);
    await listener.disconnectedAsync;
    Assert.isTrue(await RuntimeLaunchFixture.waitForExitAsync(processId));
  }

  @TestMethod
  public async startsARuntimeOfItsOwnOnceTheOneWhoseLauncherIsGoneHasFullyEnded(): Promise<void> {
    await using launch = await RuntimeLaunchFixture.createAsync();
    using channel = new BroadcastChannelFixture("nol-launcher-gone");
    const old = await RuntimeLauncherTests.startWithoutLauncherAsync(launch, [
      "import { once } from \"node:events\";",
      "export class RuntimePart {",
      "  async activateAsync() {}",
      "  async deactivateAsync() {",
      `    const channel = new BroadcastChannel(${JSON.stringify(channel.name)});`,
      "    const released = once(channel, \"message\");",
      "    channel.postMessage(\"stopping\");",
      "    await released;",
      "    channel.close();",
      "  }",
      "}"
    ].join("\n"));
    const steps: string[] = [];
    void old.waitForStopAsync().then(t => steps.push(t));
    await channel.messageAsync();

    const attaching = UpdateBarrierFixture.createLauncher(launch.createSettings(), RuntimeBuild.identity, launch.starter).attachAsync("main", new ClientListenerFixture());
    channel.send("end");
    const client = await attaching;
    steps.push("connected");

    Assert.areEqual("launcher,connected", steps.join(","));
    Assert.areNotEqual(process.pid, await launch.readProcessIdAsync());
    Assert.isFalse((await client.callAsync(ShellMethods.work, null)).hasFailed);
    await client.stopAsync(StopPolicy.IfIdle);
  }

  @TestMethod
  public async aSecondStartAsTheFirstOnesRuntimeLosesItsLauncherGetsAWorkingRuntime(): Promise<void> {
    await using launch = await RuntimeLaunchFixture.createAsync();
    const startLog = path.join(launch.dataDirectory.logsFolder, "start-0f1e2d3c-4b5a-4968-8778-695a4b3c2d1e.log");
    await mkdir(launch.dataDirectory.logsFolder, { recursive: true });
    await writeFile(startLog, String.empty);
    await writeFile(`${startLog}.waiting`, String(spawnSync(process.execPath, ["-e", String.empty]).pid));
    await launch.starter.startAsync(process.execPath, [RuntimeEntry.entryPath, "--data-dir", launch.dataDirectory.root, "--start-log", path.basename(startLog)], process.env, startLog);

    const client = await UpdateBarrierFixture.createLauncher(launch.createSettings(), RuntimeBuild.identity, launch.starter).attachAsync("main", new ClientListenerFixture());

    Assert.isFalse((await client.callAsync(ShellMethods.work, null)).hasFailed);
    await client.stopAsync(StopPolicy.IfIdle);
  }

  @TestMethod
  public async startsAgainWhenTheRuntimeItStartedLeftSilentlyForOneThatHasEndedSince(): Promise<void> {
    await using fake = await FakeRuntimeFixture.ownAsync();
    const silent = new ScriptedStarterFixture("process.exit(0);");
    const rejoining = new RejoiningStarterFixture(fake);
    const starter: IProcessStarter = {
      startAsync: async (executable, launchArguments, environment, errorFile) => {
        if (silent.processIds.length > 0)
          return await rejoining.startAsync();
        const processId = await silent.startAsync(executable, launchArguments, environment, errorFile);
        fake.release();
        return processId;
      }
    };

    const logged: string[] = [];
    const client = await UpdateBarrierFixture.createLauncher(fake.createSettings(), RuntimeServerFixture.IDENTITY, starter, t => logged.push(t)).attachAsync("main", new ClientListenerFixture());
    client.close();

    Assert.areEqual("1|1", `${silent.processIds.length}|${rejoining.starts}`);
    Assert.areEqual(
      "The runtime the launcher started exited without a reason, and no other one holds the data directory, so the launcher starts one once more.\n", logged.join(String.empty));
    Assert.areEqual(String.empty, (await readdir(fake.dataDirectory.logsFolder)).join(","));
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async keepsTheRecordOfItsStartOnlyWhileItsCallerLeavesTheConnection(isLeaving: boolean): Promise<void> {
    await using fake = await FakeRuntimeFixture.ownAsync();
    fake.release();
    const asked = Promise.withResolvers<void>();
    let isGiven = false;
    let isAskedEarly = false;
    const listener: IRuntimeClientListener = {
      isLeaving: () => {
        isAskedEarly = !isGiven;
        asked.resolve();
        return isLeaving;
      },
      onEvent: () => undefined,
      onDisconnected: () => undefined
    };
    const countAsync = async (): Promise<number> => (await readdir(fake.dataDirectory.logsFolder)).filter(t => t.endsWith(".waiting")).length;

    const client = await UpdateBarrierFixture.createLauncher(fake.createSettings(), RuntimeServerFixture.IDENTITY, new RejoiningStarterFixture(fake)).attachAsync("main", listener);
    isGiven = true;
    client.close();
    await asked.promise;
    const isRemoved = await WaitFixture.untilAsync(async () => await countAsync() === 0, isLeaving ? 100 : 5000);

    Assert.isFalse(isAskedEarly);
    Assert.areEqual(!isLeaving, isRemoved);
  }

  @TestMethod
  public async anIdleRuntimeEndsItsProcess(): Promise<void> {
    await using launch = await RuntimeLaunchFixture.createAsync();
    const listener = new ClientListenerFixture();
    const client = await UpdateBarrierFixture.createLauncher(launch.createSettings(300), RuntimeBuild.identity, launch.starter).attachAsync("main", listener);
    const processId = await launch.readProcessIdAsync();

    client.close();

    Assert.isTrue(await RuntimeLaunchFixture.waitForExitAsync(processId), "the idle runtime's process exits");
    Assert.isFalse(OwnershipLock.isOwned(launch.dataDirectory));
    Assert.isFalse(existsSync(launch.dataDirectory.discoveryFile));
    Assert.areEqual(1, listener.disconnections);
  }

  @TestMethod
  public async startsTheRuntimeWithItsLaunchTimeout(): Promise<void> {
    await using launch = await RuntimeLaunchFixture.createAsync();
    const client = await UpdateBarrierFixture.createLauncher(launch.createSettings(), RuntimeBuild.identity, launch.starter).attachAsync("main", new ClientListenerFixture());
    const processId = await launch.readProcessIdAsync();

    const launchArguments = launch.starter.launches.at(0) ?? [];
    const at = launchArguments.indexOf("--launch-timeout");

    Assert.isTrue(at > 0);
    Assert.areEqual("10000", launchArguments.at(at + 1));
    Assert.isFalse((await client.stopAsync(StopPolicy.IfIdle)).hasFailed);
    Assert.isTrue(await RuntimeLaunchFixture.waitForExitAsync(processId));
  }

  @TestMethod
  public async startsTheRuntimeWithTheDataDirectoryToTakeTheSettingsFrom(): Promise<void> {
    await using launch = await RuntimeLaunchFixture.createAsync();
    await using person = await TemporaryFolderFixture.createAsync();
    const source = new DataDirectory(person.path);
    await RuntimeLauncherTests.writeThemeAsync(source, "\"dark\"");

    await RuntimeLauncherTests.startAndStopAsync(launch, launch.createSettings().withSettingsFrom(source));

    const launchArguments = launch.starter.launches.at(0) ?? [];
    Assert.areEqual(source.root, launchArguments.at(launchArguments.indexOf("--settings-from") + 1));
    const copy = new DatabaseSync(launch.dataDirectory.shellDatabase, { readOnly: true });
    try {
      Assert.areEqual(JSON.stringify([{ value: "\"dark\"" }]), JSON.stringify(copy.prepare("SELECT value FROM setting_values WHERE name = 'desktop.theme'").all()));
    }
    finally {
      copy.close();
    }
  }

  @TestMethod
  public async startsTheRuntimeWithoutASettingsSourceByDefault(): Promise<void> {
    await using launch = await RuntimeLaunchFixture.createAsync();

    await RuntimeLauncherTests.startAndStopAsync(launch, launch.createSettings());

    Assert.isFalse((launch.starter.launches.at(0) ?? []).includes("--settings-from"));
  }

  @TestMethod
  public async aNewerBuildTakesOverAnOlderRuntime(): Promise<void> {
    await using older = await RuntimeBuildFixture.createAsync("0.0.0");
    await using launch = await RuntimeLaunchFixture.createAsync();
    const olderClient = await UpdateBarrierFixture.createLauncher(launch.createSettings(30_000, older.entryPath), older.identity, launch.starter).attachAsync("older", new ClientListenerFixture());
    const olderProcessId = await launch.readProcessIdAsync();
    olderClient.close();

    const client = await UpdateBarrierFixture.createLauncher(launch.createSettings(), RuntimeBuild.identity, launch.starter).attachAsync("main", new ClientListenerFixture());
    const processId = await launch.readProcessIdAsync();

    Assert.isNull(client.handover);
    Assert.areNotEqual(olderProcessId, processId);
    Assert.isFalse(RuntimeLaunchFixture.isRunning(olderProcessId));
    Assert.isFalse((await client.stopAsync(StopPolicy.IfIdle)).hasFailed);
    Assert.isTrue(await RuntimeLaunchFixture.waitForExitAsync(processId));
  }

  @TestMethod
  public async anOlderBuildHandsOverToANewerRuntime(): Promise<void> {
    await using newer = await RuntimeBuildFixture.createAsync("999.0.0");
    await using launch = await RuntimeLaunchFixture.createAsync();
    const newerClient = await UpdateBarrierFixture.createLauncher(launch.createSettings(30_000, newer.entryPath), newer.identity, launch.starter).attachAsync("newer", new ClientListenerFixture());
    const processId = await launch.readProcessIdAsync();

    const handover = await Assert.throwsAsync(
      () => UpdateBarrierFixture.createLauncher(launch.createSettings(), RuntimeBuild.identity, launch.starter).attachAsync("main", new ClientListenerFixture()),
      RuntimeHandoverException);

    Assert.areEqual("999.0.0", handover.handover.identity.productVersion);
    Assert.areEqual(newer.identity.fingerprint, handover.handover.identity.fingerprint);
    Assert.areEqual(process.execPath, handover.handover.executablePath);
    Assert.isTrue(RuntimeLaunchFixture.isRunning(processId), "the newer runtime keeps running");
    Assert.isFalse((await newerClient.stopAsync(StopPolicy.IfIdle)).hasFailed);
    Assert.isTrue(await RuntimeLaunchFixture.waitForExitAsync(processId));
  }

  @TestMethod
  public async aModuleWhoseRuntimePartImportsTheRuntimesApiActivatesInTheRuntimesProcess(): Promise<void> {
    await using build = await RuntimeBuildFixture.createWithModuleAsync("0.0.0", "probe", "probe.count", RuntimeLauncherTests.PROBE_PART);
    await using launch = await RuntimeLaunchFixture.createAsync();
    const client = await UpdateBarrierFixture.createLauncher(launch.createSettings(30_000, build.entryPath), build.identity, launch.starter).attachAsync("main", new ClientListenerFixture());
    const processId = await launch.readProcessIdAsync();

    const response = await client.callAsync(RuntimeLauncherTests.PROBE_COUNT, null);

    Assert.areEqual("{\"entries\":1}", JSON.stringify(response.payload));
    Assert.isTrue(existsSync(launch.dataDirectory.locateModuleDatabase("probe")));
    Assert.isFalse((await client.stopAsync(StopPolicy.IfIdle)).hasFailed);
    Assert.isTrue(await RuntimeLaunchFixture.waitForExitAsync(processId));
  }

  @TestMethod
  public async givesAModulesSettingTheDefaultTheAppsProductFileNames(): Promise<void> {
    await using build = await RuntimeBuildFixture.createWithModuleAsync("0.0.0", "probe", "probe.count", RuntimeLauncherTests.PROBE_PART);
    await build.declareSettingsAsync([
      new SettingDefinition(QualifiedName.parse("probe.restore"), "Restore", "Restores at start.", SettingType.boolean(), true, SettingLocality.Shared, [], "Probe", "Start"),
      new SettingDefinition(QualifiedName.parse("probe.other"), "Other", "Another setting.", SettingType.boolean(), true, SettingLocality.Shared, [], "Probe", "Start")
    ], { "probe.restore": false });
    await using launch = await RuntimeLaunchFixture.createAsync();
    const client = await UpdateBarrierFixture.createLauncher(launch.createSettings(30_000, build.entryPath), build.identity, launch.starter).attachAsync("main", new ClientListenerFixture());
    const processId = await launch.readProcessIdAsync();

    const snapshot = SettingsSnapshot.fromJson((await client.callAsync(ShellMethods.settings, new SettingsQuery(null).toJson())).payload);

    Assert.areEqual("probe.restore=false,probe.other=true", snapshot.definitions.filter(t => t.name.owner === "probe").map(t => `${t.name.text}=${String(t.defaultValue)}`).join());
    Assert.areEqual("probe.restore=false,probe.other=true", snapshot.entries.filter(t => t.name.owner === "probe").map(t => `${t.name.text}=${String(t.value)}`).join());
    Assert.isFalse((await client.stopAsync(StopPolicy.IfIdle)).hasFailed);
    Assert.isTrue(await RuntimeLaunchFixture.waitForExitAsync(processId));
  }

  @TestMethod
  public async keepsWhatTheRuntimeWritesToStandardErrorAfterItWasReachedWithTheEarlierRuntimesBeside(): Promise<void> {
    await using build = await RuntimeBuildFixture.createWithModuleAsync("0.0.0", "probe", "probe.complain", RuntimeLauncherTests.COMPLAINING_PART);
    await using launch = await RuntimeLaunchFixture.createAsync();
    await mkdir(launch.dataDirectory.logsFolder, { recursive: true });
    await writeFile(launch.dataDirectory.runtimeErrorsLog, "The earlier runtime's text for person@example.com.\n");
    const client = await UpdateBarrierFixture.createLauncher(launch.createSettings(30_000, build.entryPath), build.identity, launch.starter).attachAsync("main", new ClientListenerFixture());
    const processId = await launch.readProcessIdAsync();

    await client.callAsync(RuntimeLauncherTests.PROBE_COMPLAIN, null);
    Assert.isFalse((await client.stopAsync(StopPolicy.IfIdle)).hasFailed);
    Assert.isTrue(await RuntimeLaunchFixture.waitForExitAsync(processId));

    Assert.isTrue(readFileSync(launch.dataDirectory.runtimeErrorsLog, "utf8").includes(`${RuntimeLauncherTests.COMPLAINT}\n`), "the runtime's standard error follows the rename");
    Assert.areEqual("The earlier runtime's text for [redacted].\n", readFileSync(launch.dataDirectory.previousRuntimeErrorsLog, "utf8"));
    Assert.areEqual("runtime.errors.log,runtime.log,runtime.previous.errors.log", (await readdir(launch.dataDirectory.logsFolder)).sort().join(","));
  }

  @TestMethod
  public async cutsBackTheStandardErrorOfARuntimeItReachedPastItsLimit(): Promise<void> {
    await using build = await RuntimeBuildFixture.createWithModuleAsync("0.0.0", "probe", "probe.complain", RuntimeLauncherTests.COMPLAINING_PART);
    await using launch = await RuntimeLaunchFixture.createAsync();
    const client = await UpdateBarrierFixture.createLauncher(launch.createSettings(30_000, build.entryPath), build.identity, launch.starter).attachAsync("main", new ClientListenerFixture());
    const processId = await launch.readProcessIdAsync();

    await client.callAsync(RuntimeLauncherTests.PROBE_COMPLAIN, { size: 1_100_000 });
    Assert.isFalse((await client.stopAsync(StopPolicy.IfIdle)).hasFailed);
    Assert.isTrue(await RuntimeLaunchFixture.waitForExitAsync(processId));

    Assert.isTrue(statSync(launch.dataDirectory.runtimeErrorsLog).size < 1_048_576, "the runtime cut its standard error back when it stopped");
    Assert.areEqual(1_048_576, statSync(launch.dataDirectory.previousRuntimeErrorsLog).size);
  }

  @TestMethod
  public async keepsTheStartLogWhenTheEarlierErrorsCannotMoveAside(): Promise<void> {
    await using launch = await RuntimeLaunchFixture.createAsync();
    await mkdir(path.join(launch.dataDirectory.previousRuntimeErrorsLog, "held"), { recursive: true });
    await writeFile(launch.dataDirectory.runtimeErrorsLog, "The earlier runtime's text.\n");
    const client = await UpdateBarrierFixture.createLauncher(launch.createSettings(), RuntimeBuild.identity, launch.starter).attachAsync("main", new ClientListenerFixture());
    const processId = await launch.readProcessIdAsync();

    Assert.isFalse((await client.stopAsync(StopPolicy.IfIdle)).hasFailed);
    Assert.isTrue(await RuntimeLaunchFixture.waitForExitAsync(processId));
    const files = (await readdir(launch.dataDirectory.logsFolder)).sort();

    Assert.areEqual(4, files.length, files.join(","));
    Assert.isTrue(/^start-[0-9a-f-]{36}\.log$/u.test(String(files[3])), files.join(","));
    Assert.areEqual("The earlier runtime's text.\n", readFileSync(launch.dataDirectory.runtimeErrorsLog, "utf8"));
  }

  @TestMethod
  public async keepsTheStartLogWhenItCannotTakeTheErrorsLogsPlace(): Promise<void> {
    await using launch = await RuntimeLaunchFixture.createAsync();
    using held = new HeldRenameFixture(launch.dataDirectory.runtimeErrorsLog, ["EPERM"]);
    const client = await UpdateBarrierFixture.createLauncher(launch.createSettings(), RuntimeBuild.identity, launch.starter).attachAsync("main", new ClientListenerFixture());
    const processId = await launch.readProcessIdAsync();

    Assert.isFalse((await client.stopAsync(StopPolicy.IfIdle)).hasFailed);
    Assert.isTrue(await RuntimeLaunchFixture.waitForExitAsync(processId));
    const files = (await readdir(launch.dataDirectory.logsFolder)).sort();

    Assert.areEqual(1, held.attempts);
    Assert.isTrue(files.some(t => /^start-[0-9a-f-]{36}\.log$/u.test(t)), files.join(","));
    Assert.isFalse(files.includes("runtime.errors.log"), files.join(","));
  }

  @TestMethod
  public async failsWhenTheEarlierErrorsCannotBeKeptForAnotherReason(): Promise<void> {
    await using launch = await RuntimeLaunchFixture.createAsync();
    using held = new HeldOpenFixture(launch.dataDirectory.runtimeErrorsLog);
    held.fail("EIO");
    const listener = new ClientListenerFixture();

    const error = await Assert.throwsAsync(
      () => UpdateBarrierFixture.createLauncher(launch.createSettings(), RuntimeBuild.identity, launch.starter).attachAsync("main", listener), Error);
    await listener.disconnectedAsync;

    Assert.areEqual("EIO: held by the test", error.message);
    Assert.areEqual(launch.dataDirectory.runtimeErrorsLog, held.held.join(","));
    Assert.areEqual(1, listener.disconnections);
  }

  @TestMethod
  public async failsWhenTheStartLogCannotTakeTheErrorsLogsPlaceForAnotherReason(): Promise<void> {
    await using launch = await RuntimeLaunchFixture.createAsync();
    using held = new HeldRenameFixture(launch.dataDirectory.runtimeErrorsLog, ["EIO"]);
    const listener = new ClientListenerFixture();

    const error = await Assert.throwsAsync(
      () => UpdateBarrierFixture.createLauncher(launch.createSettings(), RuntimeBuild.identity, launch.starter).attachAsync("main", listener), Error);
    await listener.disconnectedAsync;

    Assert.areEqual("EIO", ErrorCodeFixture.of(error));
    Assert.areEqual(1, held.attempts);
    Assert.areEqual(1, listener.disconnections);
  }

  @TestMethod
  public reportsWorkInProgressInsteadOfTakingOver(): Promise<void> {
    return RuntimeLauncherTests.runWithHostAsync(async (fixture, settings) => {
      const host = await fixture.startAsync();
      host.work.begin("Indexing the project");
      const newer = new BuildIdentity("999.0.0", BuildIdentity.supportedProtocolVersion, "newer-build");

      const exception = await Assert.throwsAsync(() => UpdateBarrierFixture.createLauncher(settings, newer).attachAsync("main", new ClientListenerFixture()), WorkInProgressException);

      Assert.areEqual("Indexing the project", exception.work.descriptions.join(","));
      Assert.isTrue(OwnershipLock.isOwned(fixture.dataDirectory), "the runtime keeps running");
    });
  }

  @TestMethod
  public startsNothingWhenToldNotToStart(): Promise<void> {
    return RuntimeLauncherTests.runWithHostAsync(async fixture => {
      const settings = new LaunchSettings(fixture.dataDirectory, path.join(fixture.root, "missing-program"), RuntimeEntry.entryPath, {}, process.platform, 1_000, 1_000);

      const exception = await Assert.throwsAsync(
        () => UpdateBarrierFixture.createLauncher(settings, RuntimeBuild.identity).attachAsync("cli", new ClientListenerFixture(), StopPolicy.IfIdle, new AttachOptions(false)),
        NoRuntimeException);

      Assert.areEqual(`No runtime is running for ${fixture.dataDirectory.root}.`, exception.message);
      Assert.isFalse(existsSync(fixture.dataDirectory.logsFolder), "no start was tried");
    });
  }

  @TestMethod
  public attachesToARunningRuntimeWhenToldNotToStart(): Promise<void> {
    return RuntimeLauncherTests.runWithHostAsync(async (fixture, settings) => {
      const host = await fixture.startAsync();

      const client = await UpdateBarrierFixture.createLauncher(settings, RuntimeBuild.identity).attachAsync("cli", new ClientListenerFixture(), StopPolicy.IfIdle, new AttachOptions(false));

      Assert.isTrue(client.isConnected);
      Assert.isFalse((await client.stopAsync(StopPolicy.IfIdle)).hasFailed);
      Assert.areEqual("request", await host.waitForStopAsync());
    });
  }

  @TestMethod
  public refusesAnotherBuildsRuntimeWhenToldNotToTakeOver(): Promise<void> {
    return RuntimeLauncherTests.runWithHostAsync(async (fixture, settings) => {
      await fixture.startAsync();
      const newer = new BuildIdentity("999.0.0", BuildIdentity.supportedProtocolVersion, "newer-build");

      const exception = await Assert.throwsAsync(
        () => UpdateBarrierFixture.createLauncher(settings, newer).attachAsync("cli", new ClientListenerFixture(), StopPolicy.IfIdle, new AttachOptions(true, false)),
        BuildMismatchException);

      Assert.areEqual(RuntimeBuild.identity.fingerprint, exception.handover.identity.fingerprint);
      Assert.areEqual(process.execPath, exception.handover.executablePath);
      Assert.isTrue(OwnershipLock.isOwned(fixture.dataDirectory), "the runtime keeps running");
    });
  }

  @TestMethod
  public refusesToAttachToARuntimeHoldingDataFromBeforeTheShell(): Promise<void> {
    return RuntimeLauncherTests.runWithHostAsync(async (fixture, settings) => {
      await mkdir(fixture.dataDirectory.root, { recursive: true });
      await writeFile(path.join(fixture.dataDirectory.root, "noldova-desktop.db"), "old data");
      await fixture.startAsync();
      const launcher = UpdateBarrierFixture.createLauncher(settings, RuntimeBuild.identity);

      const exception = await Assert.throwsAsync(() => launcher.attachAsync("main", new ClientListenerFixture()), PreShellDataFoundException);
      const client = await launcher.moveAsideAsync("main", new ClientListenerFixture());
      const again = await launcher.moveAsideAsync("main", new ClientListenerFixture());

      Assert.areEqual(fixture.dataDirectory.root, exception.data.location);
      Assert.isTrue(client.isConnected);
      Assert.isNull(client.preShellData);
      Assert.isNull(again.preShellData);
      Assert.isFalse(existsSync(path.join(fixture.dataDirectory.root, "noldova-desktop.db")));
    });
  }

  @TestMethod
  public reportsAFailedMoveAside(): Promise<void> {
    return RuntimeLauncherTests.runWithFakeAsync(async fake => {
      const failure = new Failure(FailureCode.PreShellData, "Move it.", new PreShellData(fake.dataDirectory.root).toJson());
      fake.server.server.refuse(new Refusal(failure, ShellMethods.moveAside));
      fake.server.methods.register(ShellMethods.moveAside, { handleAsync: () => Promise.reject(new MethodFailureException(new Failure(FailureCode.Internal, "The disk is full."))) });

      const exception = await Assert.throwsAsync(
        () => UpdateBarrierFixture.createLauncher(fake.createSettings(), RuntimeServerFixture.IDENTITY).moveAsideAsync("main", new ClientListenerFixture()),
        MoveAsideRefusedException);

      Assert.areEqual("The runtime could not move the old data aside: The disk is full.", exception.message);
    });
  }

  @TestMethod
  public async reportsAnOlderRuntimeThatRefusesToStop(): Promise<void> {
    for (const failure of [new Failure(FailureCode.Internal, "It broke."), new Failure(FailureCode.Conflict, "It is busy.")]) {
      await RuntimeLauncherTests.runWithFakeAsync(async fake => {
        fake.server.methods.register(ShellMethods.stop, { handleAsync: () => Promise.reject(new MethodFailureException(failure)) });

        const exception = await Assert.throwsAsync(
          () => UpdateBarrierFixture.createLauncher(fake.createSettings(), FakeRuntimeFixture.NEWER).attachAsync("main", new ClientListenerFixture(), StopPolicy.StopWork),
          StopRefusedException);

        Assert.areEqual(`The other build's runtime refused to stop: ${failure.message}`, exception.message);
      });
    }
  }

  @TestMethod
  public takesOverTheRuntimeOfAnotherCopyOfItsBuildThatRefusedItsMainProcess(): Promise<void> {
    return RuntimeLauncherTests.runWithFakeAsync(async fake => {
      const stops: string[] = [];
      fake.server.checkMainProcessAsync = () => Promise.resolve(false);
      fake.server.methods.register(ShellMethods.stop, RuntimeLauncherTests.releasingStop(fake, stops));
      const starter = RuntimeLauncherTests.owningStarter(fake, () => {
        fake.server.checkMainProcessAsync = () => Promise.resolve(true);
      });

      const client = await UpdateBarrierFixture.createLauncher(fake.createSettings(), RuntimeServerFixture.IDENTITY, starter).attachAsync("main", new ClientListenerFixture());

      Assert.isNull(client.handover);
      Assert.isFalse(client.isRefusedAsMainProcess);
      Assert.areEqual("main", stops.join());
      Assert.areEqual(1, starter.starts);
      client.close();
    });
  }

  @TestMethod
  public failsWhenTheRuntimeRefusesItsMainProcessAgainAfterItTookOver(): Promise<void> {
    return RuntimeLauncherTests.runWithFakeAsync(async fake => {
      const stops: string[] = [];
      fake.server.checkMainProcessAsync = () => Promise.resolve(false);
      fake.server.methods.register(ShellMethods.stop, RuntimeLauncherTests.releasingStop(fake, stops));
      const starter = RuntimeLauncherTests.owningStarter(fake, () => undefined);

      const exception = await Assert.throwsAsync(
        () => UpdateBarrierFixture.createLauncher(fake.createSettings(), RuntimeServerFixture.IDENTITY, starter).attachAsync("main", new ClientListenerFixture()),
        MainProcessRefusedAgainException);

      Assert.areEqual("The runtime refused this app's main process, also after the app restarted it from its own program.", exception.message);
      Assert.areEqual("main", stops.join());
      Assert.areEqual(1, starter.starts);
      await fake.server.waitUntilAsync(() => fake.server.server.sessionCount === 0);
    });
  }

  @TestMethod
  public givesUpOnAnOlderRuntimeThatDoesNotStop(): Promise<void> {
    return RuntimeLauncherTests.runWithFakeAsync(async fake => {
      fake.server.methods.register(ShellMethods.stop, { handleAsync: () => Promise.resolve(null) });

      const exception = await Assert.throwsAsync(
        () => UpdateBarrierFixture.createLauncher(fake.createSettings(300), FakeRuntimeFixture.NEWER).attachAsync("main", new ClientListenerFixture()),
        StopTimedOutException);

      Assert.areEqual("The other build's runtime did not stop in time.", exception.message);
    });
  }

  @TestMethod
  public waitsForAnOlderRuntimeToStopPastTheLaunchTimeoutAndThenLaunchesWithAFullTimeout(): Promise<void> {
    return RuntimeLauncherTests.runWithFakeAsync(async fake => {
      const starter = await FinishedStarterFixture.prepareAsync(1_100, "It started after the stop.");
      fake.server.methods.register(ShellMethods.stop, { handleAsync: () => {
        setTimeout(() => fake.release(), 1_500);
        return Promise.resolve(null);
      } });

      const exception = await Assert.throwsAsync(
        () => UpdateBarrierFixture.createLauncher(fake.createSettings(1_000, 2_000, 10_000), FakeRuntimeFixture.NEWER, starter).attachAsync("main", new ClientListenerFixture()),
        RuntimeExitedException);

      Assert.areEqual("The runtime exited while starting: It started after the stop.", exception.message);
      Assert.areEqual(1, starter.processIds.length);
    });
  }

  @TestMethod
  public async waitsPastTheLeftoverRecordOfAnEndedProcessThatNamesAnotherAddress(): Promise<void> {
    const ended = spawnSync(process.execPath, ["-e", "0"]).pid;
    const resolving = mock.method(OwnEndpoint, "resolveAsync", () => Promise.reject(new EndpointRefusedException("/moved/runtime.sock")));
    try {
      await RuntimeLauncherTests.runWithFakeAsync(async fake => {
        const attachAsync = (): Promise<RuntimeClient> => UpdateBarrierFixture.createLauncher(fake.createSettings(300, 600), RuntimeServerFixture.IDENTITY)
          .attachAsync("main", new ClientListenerFixture());

        await Assert.throwsAsync(attachAsync, LaunchLimitReachedException);
        await fake.publishAsync(undefined, "/moved/runtime.sock");
        await Assert.throwsAsync(attachAsync, EndpointRefusedException);
      }, undefined, "/moved/runtime.sock", ended);
    }
    finally {
      resolving.mock.restore();
    }
  }

  @TestMethod
  @TestData("EPERM")
  @TestData("ESRCH")
  public async countsARecordWithAnotherAddressAsALeftoverOnlyWhenItsProcessIsGone(code: string): Promise<void> {
    const processId = 999_999_999;
    const signal = process.kill.bind(process);
    const kill = mock.method(process, "kill", (asked: number, name?: string | number) => {
      if (asked === processId)
        throw Object.assign(new Error(`kill ${code}`), { code });
      return signal(asked, name);
    });
    const resolving = mock.method(OwnEndpoint, "resolveAsync", () => Promise.reject(new EndpointRefusedException("/moved/runtime.sock")));
    try {
      await RuntimeLauncherTests.runWithFakeAsync(async fake => {
        const exception = await Assert.throwsAsync(
          () => UpdateBarrierFixture.createLauncher(fake.createSettings(300, 600), RuntimeServerFixture.IDENTITY).attachAsync("main", new ClientListenerFixture()), Error);

        Assert.areEqual(code === "EPERM" ? "EndpointRefusedException" : "LaunchLimitReachedException", exception.constructor.name);
      }, undefined, "/moved/runtime.sock", processId);
    }
    finally {
      resolving.mock.restore();
      kill.mock.restore();
    }
  }

  @TestMethod
  @TestData("kept", false, "")
  @TestData("kept", true, "third")
  @TestData("unread after", false, "")
  @TestData("unread after", true, "third")
  @TestData("taken over during", false, "")
  @TestData("taken over during", true, "third")
  @TestData("unread before", false, "")
  @TestData("unread before", true, "third")
  @TestData("taken over before", false, "")
  @TestData("taken over before", true, "third")
  public async endsNoRuntimeThatMayHaveAnsweredButALaterOne(order: string, hasLaterOwner: boolean, expected: string): Promise<void> {
    const ended: string[] = [];
    let generation = "first";
    let isUnread = order === "unread before";
    let reads = 0;
    let attempts = 0;
    const read = DiscoveryReader.readAsync.bind(DiscoveryReader);
    const mocks = [
      mock.method(LeftoverRuntimeEnder.prototype, "readGenerationAsync", () => {
        reads++;
        const found = isUnread ? String.empty : generation;
        isUnread &&= attempts === 0;
        return Promise.resolve(found);
      }),
      mock.method(LeftoverRuntimeEnder.prototype, "endRecordedAsync", (t: string) => {
        ended.push(t);
        return Promise.resolve(false);
      }),
      mock.method(DiscoveryReader, "readAsync", (...values: Parameters<typeof read>) => {
        generation = order === "taken over before" && reads === 2 ? "second" : generation;
        return read(...values);
      }),
      mock.method(RuntimeClient, "connectAsync", () => {
        attempts++;
        if (attempts > 1) {
          generation = hasLaterOwner && attempts > 2 ? "third" : generation;
          return Promise.reject(new RuntimeUnreachableException("runtime.sock"));
        }
        generation = order === "taken over during" ? "second" : generation;
        isUnread = order.startsWith("unread");
        return Promise.reject(new HandshakeClosedException());
      })
    ];
    try {
      await RuntimeLauncherTests.runWithFakeAsync(async fake => {
        await Assert.throwsAsync(() => UpdateBarrierFixture.createLauncher(fake.createSettings(300, 600), RuntimeServerFixture.IDENTITY).attachAsync("main", new ClientListenerFixture()),
          LaunchLimitReachedException);
      });
    }
    finally {
      for (const patched of mocks)
        patched.mock.restore();
    }

    Assert.areEqual(expected, ended.join());
  }

  @TestMethod
  public givesUpAtItsLimitOnAnOwnedDirectoryWhoseRuntimeItCannotReach(): Promise<void> {
    return RuntimeLauncherTests.runWithFakeAsync(async fake => {
      await fake.server.server.closeAsync();
      const told: boolean[] = [];

      const exception = await Assert.throwsAsync(
        () => UpdateBarrierFixture.createLauncher(fake.createSettings(300, 600), RuntimeServerFixture.IDENTITY)
          .attachAsync("main", Object.assign(new ClientListenerFixture(), { onClosing: (isClosing: boolean) => told.push(isClosing) })),
        LaunchLimitReachedException);

      Assert.areEqual("A runtime held the data directory but was not reachable within 1 s.", exception.message);
      Assert.areEqual("true", told.join());
    });
  }

  @TestMethod
  public stopsWithoutAStartWhenTheOtherEndsAccountIsRefused(): Promise<void> {
    return RuntimeLauncherTests.runWithFakeAsync(async fake => {
      const refusing = mock.method(PeerAccountCheck.prototype, "isSameAccount", () => {
        throw new PeerAccountException("Another account.");
      });
      const starter = new ScriptedStarterFixture("process.exitCode = 1;");
      try {
        await Assert.throwsAsync(
          () => UpdateBarrierFixture.createLauncher(fake.createSettings(), RuntimeServerFixture.IDENTITY, starter).attachAsync("main", new ClientListenerFixture()), PeerAccountException);
      }
      finally {
        refusing.mock.restore();
      }

      Assert.areEqual(0, starter.processIds.length);
      Assert.isTrue(OwnershipLock.isOwned(fake.dataDirectory));
    });
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  public async connectsOnlyToTheSocketInItsOwnDataDirectory(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-else-");
    let connections = 0;
    const other = createServer(() => connections++);
    const elsewhere = await LocalEndpointFixture.openAsync(other, path.join(folder.path, "runtime.sock"));
    try {
      await RuntimeLauncherTests.runWithFakeAsync(async fake => {
        const client = await UpdateBarrierFixture.createLauncher(fake.createSettings(), RuntimeServerFixture.IDENTITY).attachAsync("main", new ClientListenerFixture());
        client.close();
      });
      for (const published of [String(elsewhere), "tcp://127.0.0.1:4100"])
        await RuntimeLauncherTests.runWithFakeAsync(async fake => {
          await Assert.throwsAsync(() => UpdateBarrierFixture.createLauncher(fake.createSettings(), RuntimeServerFixture.IDENTITY).attachAsync("main", new ClientListenerFixture()),
            EndpointRefusedException);
          Assert.areEqual(0, fake.server.server.sessionCount);
        }, undefined, published);
    }
    finally {
      await new Promise<void>(resolve => other.close(() => resolve()));
    }

    Assert.areEqual(0, connections);
  }

  @TestMethod
  public passesOnARefusedConnection(): Promise<void> {
    return RuntimeLauncherTests.runWithFakeAsync(async fake => {
      const exception = await Assert.throwsAsync(
        () => UpdateBarrierFixture.createLauncher(fake.createSettings(), RuntimeServerFixture.IDENTITY).attachAsync("main", new ClientListenerFixture()),
        ConnectionRefusedException);

      Assert.areEqual(FailureCode.Unauthorized, exception.failure?.code);
    }, "wrong-token");
  }

  @TestMethod
  public triesAgainWhenTheRuntimeThatRefusedTheTokenHasPublishedAnother(): Promise<void> {
    return RuntimeLauncherTests.runWithFakeAsync(async fake => {
      const earlier = readFileSync(fake.dataDirectory.discoveryFile, "utf8");
      let open = 0;
      fake.server.onChange = () => {
        if (fake.server.server.sessionCount > open)
          RuntimeLauncherTests.publish(fake.dataDirectory.discoveryFile, earlier.replace("earlier-token", RuntimeServerFixture.TOKEN));
        open = fake.server.server.sessionCount;
      };

      const client = await UpdateBarrierFixture.createLauncher(fake.createSettings(), RuntimeServerFixture.IDENTITY).attachAsync("main", new ClientListenerFixture());

      Assert.isTrue(client.isConnected);
      client.close();
    }, "earlier-token");
  }

  @TestMethod
  public passesOnATokenRefusedAgainAfterEachNewPublication(): Promise<void> {
    return RuntimeLauncherTests.runWithFakeAsync(async fake => {
      const earlier = readFileSync(fake.dataDirectory.discoveryFile, "utf8");
      let publications = 0;
      let open = 0;
      let connections = 0;
      fake.server.onChange = () => {
        if (fake.server.server.sessionCount > open) {
          connections++;
          RuntimeLauncherTests.publish(fake.dataDirectory.discoveryFile, earlier.replace("earlier-token", `other-token-${++publications}`));
        }
        open = fake.server.server.sessionCount;
      };

      const exception = await Assert.throwsAsync(
        () => UpdateBarrierFixture.createLauncher(fake.createSettings(), RuntimeServerFixture.IDENTITY).attachAsync("main", new ClientListenerFixture()),
        ConnectionRefusedException);

      Assert.areEqual(FailureCode.Unauthorized, exception.failure?.code);
      Assert.areEqual(4, connections);
    }, "earlier-token");
  }

  @TestMethod
  public passesOnUnreadableDiscovery(): Promise<void> {
    return RuntimeLauncherTests.runWithFakeAsync(async fake => {
      await Assert.throwsAsync(
        () => UpdateBarrierFixture.createLauncher(fake.createSettings(), RuntimeServerFixture.IDENTITY).attachAsync("main", new ClientListenerFixture()),
        Error);
    }, undefined, "tcp://127.0.0.1:port");
  }

  @TestMethod
  public reportsARuntimeThatCannotStart(): Promise<void> {
    return RuntimeLauncherTests.runWithHostAsync(async fixture => {
      const missing = path.join(fixture.root, "missing-program");
      const settings = new LaunchSettings(fixture.dataDirectory, missing, RuntimeEntry.entryPath, {}, "win32", 1_000, 1_000);

      const exception = await Assert.throwsAsync(() => UpdateBarrierFixture.createLauncher(settings, RuntimeBuild.identity).attachAsync("main", new ClientListenerFixture()), LaunchStartFailedException);

      Assert.areEqual(`The program ${missing} could not be started.`, exception.message);
      Assert.isInstanceOf(exception.cause, Error);
    });
  }

  @TestMethod
  public async waitsPastItsTimeoutWhileTheRuntimeItStartedOwnsTheDirectory(): Promise<void> {
    await using fake = await FakeRuntimeFixture.ownAsync();
    const starter = new ScriptedStarterFixture("setInterval(() => {}, 1000);");
    const settings = fake.createSettings(200, 5_000);
    using _waits = new PassedWaitsFixture(async passed => {
      if (passed >= settings.launchTimeout) {
        Assert.areEqual(1, starter.processIds.length);
        await fake.publishAsync();
      }
    });

    try {
      const client = await UpdateBarrierFixture.createLauncher(settings, RuntimeServerFixture.IDENTITY, starter).attachAsync("main", new ClientListenerFixture());
      client.close();
      Assert.areEqual(1, starter.processIds.length);
    }
    finally {
      await RuntimeLauncherTests.stopStartedProcessesAsync(starter);
    }
  }

  @TestMethod
  public async waitsPastItsTimeoutForARuntimeThatWonTheDirectoryFromTheOneItStarted(): Promise<void> {
    await using fake = await FakeRuntimeFixture.ownAsync();
    const starter = new ScriptedStarterFixture("process.exit(0);");
    const settings = fake.createSettings(200, 5_000);
    using _waits = new PassedWaitsFixture(async passed => {
      if (passed >= settings.launchTimeout) {
        Assert.areEqual(1, starter.processIds.length);
        for (const processId of starter.processIds)
          Assert.isTrue(await RuntimeLaunchFixture.waitForExitAsync(processId));
        await fake.publishAsync();
      }
    });

    const client = await UpdateBarrierFixture.createLauncher(settings, RuntimeServerFixture.IDENTITY, starter).attachAsync("main", new ClientListenerFixture());
    client.close();

    Assert.areEqual(1, starter.processIds.length);
    Assert.areEqual(String.empty, (await readdir(fake.dataDirectory.logsFolder)).join(","), "the start log of a runtime that is not the one reached is removed");
  }

  @TestMethod
  public async removesTheStartLogAndKeepsNoErrorsWhenItNeverReachesTheRuntime(): Promise<void> {
    await using fake = await FakeRuntimeFixture.ownAsync();
    fake.release();
    const starter = new ScriptedStarterFixture("console.error(\"The runtime never published.\"); setInterval(() => {}, 1000);");

    const exception = await Assert.throwsAsync(
      () => UpdateBarrierFixture.createLauncher(fake.createSettings(400), RuntimeServerFixture.IDENTITY, starter).attachAsync("main", new ClientListenerFixture()),
      LaunchTimedOutException);
    const processId = Number(starter.processIds[0]);
    process.kill(processId);

    Assert.areEqual("The runtime did not start in time.", exception.message);
    Assert.areEqual(String.empty, (await readdir(fake.dataDirectory.logsFolder)).join(","));
    Assert.isTrue(await RuntimeLaunchFixture.waitForExitAsync(processId));
  }

  @TestMethod
  public async refusesOnTheNextPassWhenItsClockPassesTheLaunchTimeoutWithinAPass(): Promise<void> {
    await using fake = await FakeRuntimeFixture.ownAsync();
    fake.release();
    const starter = new ScriptedStarterFixture("setInterval(() => {}, 1000);");
    const launcher = UpdateBarrierFixture.createLauncher(fake.createSettings(30, 60_000), RuntimeServerFixture.IDENTITY, starter);
    const guard = new AbortController();
    let time = Date.now();
    const clock = mock.method(Date, "now", () => time++);

    try {
      const exception = await Assert.throwsAsync(
        () => Promise.race([launcher.attachAsync("main", new ClientListenerFixture()), delay(5_000, null, { signal: guard.signal })]),
        LaunchTimedOutException);

      Assert.areEqual("The runtime did not start in time.", exception.message);
    }
    finally {
      clock.mock.restore();
      guard.abort();
      for (const processId of starter.processIds)
        process.kill(processId);
    }
    Assert.isTrue(await RuntimeLaunchFixture.waitForExitAsync(Number(starter.processIds[0])));
  }

  @TestMethod
  public async givesUpAtItsLimitWhenTheDirectoryStaysOwnedButNoRuntimeIsReachable(): Promise<void> {
    await using fake = await FakeRuntimeFixture.ownAsync();
    const starter = new ScriptedStarterFixture("setInterval(() => {}, 1000);");

    const exception = await Assert.throwsAsync(
      () => UpdateBarrierFixture.createLauncher(fake.createSettings(200, 800), RuntimeServerFixture.IDENTITY, starter).attachAsync("main", new ClientListenerFixture()),
      LaunchLimitReachedException);
    const processId = Number(starter.processIds[0]);
    process.kill(processId);

    Assert.areEqual("A runtime held the data directory but was not reachable within 1 s.", exception.message);
    Assert.areEqual(String.empty, (await readdir(fake.dataDirectory.logsFolder)).join(","));
    Assert.isTrue(await RuntimeLaunchFixture.waitForExitAsync(processId));
  }

  @TestMethod
  public async retriesAStalledCopyAndWaitsForVerificationWithoutStartingAnother(): Promise<void> {
    await using fake = await FakeRuntimeFixture.ownAsync();
    await mkdir(fake.dataDirectory.logsFolder, { recursive: true });
    const id = "c3994db9-7889-4859-b422-6dd2c2e32025";
    const permit = `${fake.dataDirectory.startProgressFile}.${id}`;
    await writeFile(permit, String.empty);
    await writeFile(fake.dataDirectory.startProgressFile, `${process.pid} 1 copy ${id}`);
    const starter = new ScriptedStarterFixture(String.empty);
    const launcher = UpdateBarrierFixture.createLauncher(fake.createSettings(200, 500), RuntimeServerFixture.IDENTITY, starter);
    const steps: string[] = [];
    const listener = Object.assign(new ClientListenerFixture(), { onStartProgress: (text: string) => steps.push(text) });
    await Assert.throwsAsync(() => launcher.attachAsync("main", listener), LaunchLimitReachedException);
    Assert.areEqual("Copying your data", steps[0]);
    await writeFile(fake.dataDirectory.startProgressFile, `${process.pid} 2 verify ${id}`);
    const earlier = new Date(Date.now() - 3_000);
    await utimes(fake.dataDirectory.startProgressFile, earlier, earlier);

    const reported = Promise.withResolvers<void>();
    const retry = UpdateBarrierFixture.createLauncher(fake.createSettings(100, 200), RuntimeServerFixture.IDENTITY, starter);
    const checks: string[] = [];
    const connecting = retry.attachAsync("second", Object.assign(new ClientListenerFixture(), {
      onStartProgress: (text: string, elapsed: string) => {
        checks.push(`${text} · ${elapsed}`);
        if (checks.length === 2)
          reported.resolve();
      }
    }));
    await Promise.race([reported.promise, connecting]);
    Assert.areEqual(2, checks.length);
    Assert.isTrue(checks.every(t => t.startsWith("Checking the copy of your data · ")));
    Assert.areNotEqual(checks[0], checks[1]);
    await fake.publishAsync();
    const client = await connecting;
    client.close();
    Assert.areEqual(0, starter.processIds.length);
  }

  @TestMethod
  public async theCopyCanStillBeCancelledAsVerificationStarts(): Promise<void> {
    await using fake = await FakeRuntimeFixture.ownAsync();
    await mkdir(fake.dataDirectory.logsFolder, { recursive: true });
    const id = "c3994db9-7889-4859-b422-6dd2c2e32025";
    const file = fake.dataDirectory.startProgressFile;
    const permit = `${file}.${id}`;
    await writeFile(permit, String.empty);
    await writeFile(file, `${process.pid} 1 copy ${id}`);
    const starter = new ScriptedStarterFixture(String.empty);
    const launcher = UpdateBarrierFixture.createLauncher(fake.createSettings(), RuntimeServerFixture.IDENTITY, starter);
    const seen = Promise.withResolvers<void>();
    const listener = Object.assign(new ClientListenerFixture(), {
      onStartProgress: (text: string, _elapsed: string, cancel?: () => void) => {
        if (text === "Copying your data") {
          writeFileSync(file, `${process.pid} 2 verify ${id}`);
          cancel?.();
          seen.resolve();
        }
      }
    });
    const connecting = launcher.attachAsync("main", listener);
    await Promise.race([seen.promise, connecting]);
    Assert.isTrue(existsSync(`${permit}.quit`));
    await fake.publishAsync();
    (await connecting).close();
    Assert.areEqual(0, starter.processIds.length);
  }

  @TestMethod
  public async quittingWithdrawsOnlyThePermitForTheObservedVerification(): Promise<void> {
    await using fake = await FakeRuntimeFixture.ownAsync();
    await mkdir(fake.dataDirectory.logsFolder, { recursive: true });
    const id = "c3994db9-7889-4859-b422-6dd2c2e32025";
    const permit = `${fake.dataDirectory.startProgressFile}.${id}`;
    await writeFile(permit, String.empty);
    await writeFile(fake.dataDirectory.startProgressFile, `${process.pid} 1 verify ${id}`);
    const earlier = new Date(Date.now() - 180_000);
    await utimes(fake.dataDirectory.startProgressFile, earlier, earlier);
    const starter = new ScriptedStarterFixture(String.empty);
    const launcher = UpdateBarrierFixture.createLauncher(fake.createSettings(), RuntimeServerFixture.IDENTITY, starter);
    const seen = Promise.withResolvers<void>();
    const listener = Object.assign(new ClientListenerFixture(), {
      onStartProgress: (text: string, elapsed: string, cancel?: () => void) => {
        Assert.areEqual("Checking the copy of your data", text);
        Assert.areEqual("3 min", elapsed);
        cancel?.();
        cancel?.();
        seen.resolve();
      }
    });
    const connecting = launcher.attachAsync("main", listener);
    await Promise.race([seen.promise, connecting]);
    Assert.isFalse(existsSync(permit));
    Assert.isTrue(existsSync(`${permit}.quit`));
    await fake.publishAsync();
    (await connecting).close();
    Assert.areEqual(0, starter.processIds.length);
  }

  @TestMethod
  public async waitsPastItsLimitForARestoreAndNamesIt(): Promise<void> {
    await using fake = await FakeRuntimeFixture.ownAsync();
    await mkdir(fake.dataDirectory.logsFolder, { recursive: true });
    const progress = new StartProgress(fake.dataDirectory.startProgressFile, new TextOutputFixture(), 20);
    const restored = Promise.withResolvers<void>();
    const restoring = progress.reportWhileAsync("restore", () => restored.promise);
    const starter = new RejoiningStarterFixture(fake);
    const launcher = UpdateBarrierFixture.createLauncher(fake.createSettings(100, 1_000), RuntimeServerFixture.IDENTITY, starter);
    const texts: string[] = [];
    const early = [String.empty, "0 s", "1 s", "2 s"];
    const listener = Object.assign(new ClientListenerFixture(), {
      onStartProgress: (text: string, elapsed: string) => {
        texts.push(text);
        if (!early.includes(elapsed))
          restored.resolve();
      }
    });

    const connecting = launcher.attachAsync("main", listener);
    await Promise.race([restoring, connecting]);
    await fake.publishAsync();
    (await connecting).close();

    Assert.areEqual("Restoring your backup", [...new Set(texts)].filter(t => t.length > 0).join());
    Assert.areEqual(0, starter.starts);
  }

  @TestMethod
  public explainsOnlyAnUpdateAfterThreeSeconds(): void {
    const activity = new StartActivity("Updating your data");
    const text = "Your files are kept.";
    Assert.isTrue(Object.isUndefined(activity.explanation(null, 3000)));
    Assert.isTrue(Object.isUndefined(StartActivity.none.explanation(text, 3000)));
    Assert.areEqual(text, activity.explanation(text, 2999)?.text);
    Assert.areEqual(false, activity.explanation(text, 2999)?.visible);
    Assert.areEqual(true, activity.explanation(text, 3000)?.visible);
  }

  @TestMethod
  @TestData("migrate", 60_000)
  @TestData("migrate", -60_000)
  @TestData("verify", -60_000)
  public async reportsTheAppsExplanationOnlyDuringMigrationFromTheTimeOfTheProgressFile(operation: string, offset: number): Promise<void> {
    await using fake = await FakeRuntimeFixture.ownAsync();
    await mkdir(fake.dataDirectory.logsFolder, { recursive: true });
    const file = fake.dataDirectory.startProgressFile;
    const step = operation === "verify" ? "verify c3994db9-7889-4859-b422-6dd2c2e32025" : "migrate";
    await writeFile(file, `${process.pid} 1 ${step}`);
    const modified = new Date(Date.now() + offset);
    await utimes(file, modified, modified);
    const text = "Your files are kept.";
    const settings = new LaunchSettings(fake.dataDirectory, process.execPath, RuntimeEntry.entryPath, {}, process.platform,
      30_000, 5_000, undefined, 5_000, 5_000, null, text);
    const starter = new RejoiningStarterFixture(fake);
    const launcher = UpdateBarrierFixture.createLauncher(settings, RuntimeServerFixture.IDENTITY, starter);
    const reports: (StartExplanation | undefined)[] = [];
    const listener = Object.assign(new ClientListenerFixture(), {
      onStartProgress: (description: string, _elapsed: string, _cancel?: () => void, explanation?: StartExplanation) => {
        if (starter.starts === 0) {
          Assert.areEqual(operation === "verify" ? "Checking the copy of your data" : "Updating your data", description);
          reports.push(explanation);
          fake.release();
        }
      }
    });
    const client = await launcher.attachAsync("second", listener);
    client.close();
    Assert.areEqual(1, reports.length);
    if (operation === "verify")
      Assert.isTrue(Object.isUndefined(reports[0]));
    else {
      Assert.isTrue(reports[0] instanceof StartExplanation);
      Assert.areEqual(text, reports[0]?.text);
      Assert.areEqual(offset < 0, reports[0]?.visible);
    }
  }

  @TestMethod
  public async startsOnceWhenTheRuntimeItWasJoiningReleasesOwnershipBeforeDiscovery(): Promise<void> {
    await using fake = await FakeRuntimeFixture.ownAsync();
    await mkdir(fake.dataDirectory.logsFolder, { recursive: true });
    await writeFile(fake.dataDirectory.startProgressFile, `${process.pid} 1 900000 migrate`);
    const starter = new RejoiningStarterFixture(fake);
    const launcher = UpdateBarrierFixture.createLauncher(fake.createSettings(), RuntimeServerFixture.IDENTITY, starter);
    const listener = Object.assign(new ClientListenerFixture(), {
      onStartProgress: (text: string) => {
        if (starter.starts === 0) {
          Assert.areEqual("Updating your data", text);
          fake.release();
        }
      }
    });
    const client = await launcher.attachAsync("second", listener);
    client.close();
    Assert.areEqual(1, starter.starts);
  }

  @TestMethod
  public async relaunchWaitsPastItsLimitForACancelledCheckAndThenStartsExactlyOnce(): Promise<void> {
    await using fake = await FakeRuntimeFixture.ownAsync();
    await mkdir(fake.dataDirectory.logsFolder, { recursive: true });
    const id = "c3994db9-7889-4859-b422-6dd2c2e32025";
    const file = fake.dataDirectory.startProgressFile;
    await writeFile(`${file}.${id}.quit`, String.empty);
    await writeFile(file, `${process.pid} 1 verify ${id}`);
    const starter = new RejoiningStarterFixture(fake);
    const launcher = UpdateBarrierFixture.createLauncher(fake.createSettings(100, 200), RuntimeServerFixture.IDENTITY, starter);
    const times: string[] = [];
    const listener = Object.assign(new ClientListenerFixture(), {
      onStartProgress: (text: string, elapsed: string) => {
        if (starter.starts > 0)
          return;
        Assert.areEqual("Checking the copy of your data", text);
        times.push(elapsed);
        if (times.length === 2)
          fake.release();
      }
    });
    const client = await launcher.attachAsync("second", listener);
    client.close();
    Assert.areEqual(2, times.length);
    Assert.areNotEqual(times[0], times[1]);
    Assert.areEqual(1, starter.starts);
  }

  @TestMethod
  public async reportsWhenItCannotWithdrawPermissionOnQuit(): Promise<void> {
    await using fake = await FakeRuntimeFixture.ownAsync();
    await mkdir(fake.dataDirectory.logsFolder, { recursive: true });
    const id = "c3994db9-7889-4859-b422-6dd2c2e32025";
    const permit = `${fake.dataDirectory.startProgressFile}.${id}`;
    await writeFile(permit, String.empty);
    await mkdir(`${permit}.quit`);
    await writeFile(fake.dataDirectory.startProgressFile, `${process.pid} 1 verify ${id}`);
    const logged: string[] = [];
    const launcher = UpdateBarrierFixture.createLauncher(fake.createSettings(), RuntimeServerFixture.IDENTITY, undefined, t => logged.push(t));
    const seen = Promise.withResolvers<void>();
    const listener = Object.assign(new ClientListenerFixture(), {
      onStartProgress: (_text: string, _elapsed: string, cancel?: () => void) => {
        cancel?.();
        seen.resolve();
      }
    });
    const connecting = launcher.attachAsync("main", listener);
    await Promise.race([seen.promise, connecting]);
    await fake.publishAsync();
    (await connecting).close();
    Assert.isTrue(logged.some(t => t.startsWith("The launcher could not withdraw permission to migrate") && t.includes(permit)));
  }

  @TestMethod
  public async keepsWaitingPastItsLimitWhileTheStartingRuntimeReportsProgress(): Promise<void> {
    await using fake = await FakeRuntimeFixture.ownAsync();
    await mkdir(fake.dataDirectory.logsFolder, { recursive: true });
    await writeFile(fake.dataDirectory.startProgressFile, "left by an earlier start");
    const starter = new ScriptedStarterFixture("setInterval(() => {}, 1000);");
    using waits = new PassedWaitsFixture(async passed => {
      if (passed < 10_000)
        await writeFile(fake.dataDirectory.startProgressFile, String(passed));
    });

    const exception = await Assert.throwsAsync(
      () => UpdateBarrierFixture.createLauncher(fake.createSettings(200, 5_000), RuntimeServerFixture.IDENTITY, starter).attachAsync("main", new ClientListenerFixture()),
      LaunchLimitReachedException);
    const processId = Number(starter.processIds[0]);
    process.kill(processId);

    Assert.areEqual("A runtime held the data directory but was not reachable within 5 s.", exception.message);
    Assert.areEqual([200, ...new Array<number>(15).fill(1_000)].join(), waits.asked);
    Assert.isTrue(await RuntimeLaunchFixture.waitForExitAsync(processId));
  }

  @TestMethod
  public async waitsTheLongerTimeTheStartingRuntimeAnnouncesForAStepItCannotMeasure(): Promise<void> {
    await using fake = await FakeRuntimeFixture.ownAsync();
    await mkdir(fake.dataDirectory.logsFolder, { recursive: true });
    const starter = new ScriptedStarterFixture("setInterval(() => {}, 1000);");
    using waits = new PassedWaitsFixture(async passed => {
      if (passed === 0)
        await writeFile(fake.dataDirectory.startProgressFile, "1 1 10000");
    });

    const exception = await Assert.throwsAsync(
      () => UpdateBarrierFixture.createLauncher(fake.createSettings(200, 5_000), RuntimeServerFixture.IDENTITY, starter).attachAsync("main", new ClientListenerFixture()),
      LaunchLimitReachedException);
    const processId = Number(starter.processIds[0]);
    process.kill(processId);

    Assert.areEqual("A runtime held the data directory but was not reachable within 10 s.", exception.message);
    Assert.areEqual([200, ...new Array<number>(10).fill(1_000)].join(), waits.asked);
    Assert.isTrue(await RuntimeLaunchFixture.waitForExitAsync(processId));
  }

  @TestMethod
  public async waitsTheRestOfAStepTheRuntimeAnnouncedBeforeTheLauncherCame(): Promise<void> {
    await using fake = await FakeRuntimeFixture.ownAsync();
    await mkdir(fake.dataDirectory.logsFolder, { recursive: true });
    using waits = new PassedWaitsFixture();
    await writeFile(fake.dataDirectory.startProgressFile, `${process.pid} 1 4000`);
    const modified = (waits.started - 1_000 + 0.375) / 1000;
    await utimes(fake.dataDirectory.startProgressFile, modified, modified);
    const starter = new ScriptedStarterFixture("setInterval(() => {}, 1000);");

    const error = await Assert.throwsAsync(
      () => UpdateBarrierFixture.createLauncher(fake.createSettings(200, 1_000), RuntimeServerFixture.IDENTITY, starter).attachAsync("second", new ClientListenerFixture()),
      LaunchLimitReachedException);
    const processId = Number(starter.processIds[0]);
    process.kill(processId);

    Assert.areEqual("A runtime held the data directory but was not reachable within 3 s.", error.message);
    Assert.areEqual("200,1000,1000,801", waits.asked);
    Assert.isTrue(await RuntimeLaunchFixture.waitForExitAsync(processId));
  }

  @TestMethod
  public async waitsOnlyItsLimitForAStepAnnouncedByARuntimeThatHasExited(): Promise<void> {
    await using fake = await FakeRuntimeFixture.ownAsync();
    await mkdir(fake.dataDirectory.logsFolder, { recursive: true });
    const exited = spawnSync(process.execPath, ["-e", String.empty]).pid;
    await writeFile(fake.dataDirectory.startProgressFile, `${exited} 1 600000`);
    const started = Date.now();
    const starter = new ScriptedStarterFixture("setInterval(() => {}, 1000);");

    await Assert.throwsAsync(
      () => UpdateBarrierFixture.createLauncher(fake.createSettings(200, 1_000), RuntimeServerFixture.IDENTITY, starter).attachAsync("main", new ClientListenerFixture()),
      LaunchLimitReachedException);
    const elapsed = Date.now() - started;
    const processId = Number(starter.processIds[0]);
    process.kill(processId);

    Assert.isTrue(elapsed < 60_000, `The launcher waited ${elapsed} ms for a step announced by a runtime that had exited.`);
    Assert.isTrue(await RuntimeLaunchFixture.waitForExitAsync(processId));
  }

  @TestMethod
  public async waitsNoLongerThanTheAnnouncedStepWhenItsFileIsDatedInTheFuture(): Promise<void> {
    await using fake = await FakeRuntimeFixture.ownAsync();
    await mkdir(fake.dataDirectory.logsFolder, { recursive: true });
    using waits = new PassedWaitsFixture();
    await writeFile(fake.dataDirectory.startProgressFile, `${process.pid} 1 3000`);
    const future = new Date(waits.started + 3_600_000);
    await utimes(fake.dataDirectory.startProgressFile, future, future);
    const starter = new ScriptedStarterFixture("setInterval(() => {}, 1000);");

    await Assert.throwsAsync(
      () => UpdateBarrierFixture.createLauncher(fake.createSettings(200, 1_000), RuntimeServerFixture.IDENTITY, starter).attachAsync("second", new ClientListenerFixture()),
      LaunchLimitReachedException);
    const processId = Number(starter.processIds[0]);
    process.kill(processId);

    Assert.areEqual("200,1000,1000,800", waits.asked);
    Assert.isTrue(await RuntimeLaunchFixture.waitForExitAsync(processId));
  }

  @TestMethod
  public async waitsOnlyItsLimitOnceTheOwnerRemovesAStepAnotherLiveProcessAnnounced(): Promise<void> {
    await using fake = await FakeRuntimeFixture.ownAsync();
    await mkdir(fake.dataDirectory.logsFolder, { recursive: true });
    await writeFile(fake.dataDirectory.startProgressFile, `${process.pid} 1 600000`);
    const file = JSON.stringify(fake.dataDirectory.startProgressFile);
    const started = Date.now();
    const starter = new ScriptedStarterFixture(`require("node:fs").rmSync(${file}); setInterval(() => {}, 1000);`);

    await Assert.throwsAsync(
      () => UpdateBarrierFixture.createLauncher(fake.createSettings(200, 1_000), RuntimeServerFixture.IDENTITY, starter).attachAsync("main", new ClientListenerFixture()),
      LaunchLimitReachedException);
    const elapsed = Date.now() - started;
    const processId = Number(starter.processIds[0]);
    process.kill(processId);

    Assert.isTrue(elapsed < 300_000, `The launcher waited ${elapsed} ms for a step another process had announced.`);
    Assert.isTrue(await RuntimeLaunchFixture.waitForExitAsync(processId));
  }

  @TestMethod
  public async waitsOnlyItsLimitForAStepAnnouncedByAProcessItMayNotSignal(): Promise<void> {
    await using fake = await FakeRuntimeFixture.ownAsync();
    await mkdir(fake.dataDirectory.logsFolder, { recursive: true });
    await writeFile(fake.dataDirectory.startProgressFile, "999999999 1 600000");
    const signal = process.kill.bind(process);
    const kill = mock.method(process, "kill", (processId: number, name?: string | number) => {
      if (processId === 999_999_999)
        throw Object.assign(new Error("kill EPERM"), { code: "EPERM" });
      return signal(processId, name);
    });
    const started = Date.now();
    const starter = new ScriptedStarterFixture("setInterval(() => {}, 1000);");

    try {
      await Assert.throwsAsync(
        () => UpdateBarrierFixture.createLauncher(fake.createSettings(200, 1_000), RuntimeServerFixture.IDENTITY, starter).attachAsync("main", new ClientListenerFixture()),
        LaunchLimitReachedException);
    }
    finally {
      kill.mock.restore();
    }
    const elapsed = Date.now() - started;
    const processId = Number(starter.processIds[0]);
    process.kill(processId);

    Assert.isTrue(elapsed < 300_000, `The launcher waited ${elapsed} ms for a step it could not tie to a runtime.`);
    Assert.isTrue(await RuntimeLaunchFixture.waitForExitAsync(processId));
  }

  @TestMethod
  public async failsWithAnyOtherErrorFromTheCheckOfTheProcessThatAnnouncedAStep(): Promise<void> {
    await using fake = await FakeRuntimeFixture.ownAsync();
    await mkdir(fake.dataDirectory.logsFolder, { recursive: true });
    await writeFile(fake.dataDirectory.startProgressFile, "999999999 1 600000");
    const signal = process.kill.bind(process);
    const failure = Object.assign(new Error("kill EINVAL"), { code: "EINVAL" });
    const kill = mock.method(process, "kill", (processId: number, name?: string | number) => {
      if (processId === 999_999_999)
        throw failure;
      return signal(processId, name);
    });
    const starter = new ScriptedStarterFixture("setInterval(() => {}, 1000);");

    try {
      const thrown = await Assert.throwsAsync(
        () => UpdateBarrierFixture.createLauncher(fake.createSettings(200, 1_000), RuntimeServerFixture.IDENTITY, starter).attachAsync("main", new ClientListenerFixture()), Error);

      Assert.isTrue(thrown === failure, thrown.message);
      Assert.areEqual(0, starter.processIds.length);
    }
    finally {
      kill.mock.restore();
    }
  }

  @TestMethod
  public async attachesToARunningRuntimeWhoseStartProgressCannotBeRead(): Promise<void> {
    await using launch = await RuntimeLaunchFixture.createAsync();
    const first = await UpdateBarrierFixture.createLauncher(launch.createSettings(), RuntimeBuild.identity, launch.starter).attachAsync("main", new ClientListenerFixture());
    const processId = await launch.readProcessIdAsync();
    await mkdir(launch.dataDirectory.startProgressFile);
    const logged: string[] = [];

    const second = await UpdateBarrierFixture.createLauncher(launch.createSettings(), RuntimeBuild.identity, launch.starter, t => logged.push(t)).attachAsync("second", new ClientListenerFixture());
    second.close();
    const response = await first.stopAsync(StopPolicy.IfIdle);

    Assert.isFalse(response.hasFailed);
    Assert.areEqual(1, logged.length);
    Assert.isTrue(logged[0]?.startsWith(`The launcher could not read the runtime's start progress in ${launch.dataDirectory.startProgressFile}, so it waits only its usual limit: Error: EISDIR`) === true,
      String(logged[0]));
    Assert.isTrue(await RuntimeLaunchFixture.waitForExitAsync(processId), "the runtime process exits");
  }

  @TestMethod
  public async reportsWhyTheRuntimeItStartedExitedAfterItsTimeout(): Promise<void> {
    await using fake = await FakeRuntimeFixture.ownAsync();
    const starter = new ScriptedStarterFixture(`setTimeout(() => { console.error("The database is damaged."); process.exit(1); }, 400);`);
    const attaching = Assert.throwsAsync(
      () => UpdateBarrierFixture.createLauncher(fake.createSettings(200, 5_000), RuntimeServerFixture.IDENTITY, starter).attachAsync("main", new ClientListenerFixture()),
      RuntimeExitedException);

    Assert.isTrue(await WaitFixture.untilAsync(() => starter.processIds.length > 0, 5_000), "The launcher started no runtime within 5 s.");
    Assert.isTrue(await RuntimeLaunchFixture.waitForExitAsync(Number(starter.processIds[0])));
    fake.release();
    const exception = await attaching;

    Assert.areEqual("The runtime exited while starting: The database is damaged.", exception.message);
    Assert.areEqual(String.empty, (await readdir(fake.dataDirectory.logsFolder)).join(","));
  }

  @TestMethod
  public async reportsWhyTheRuntimeItStartedExitedWhenStartingItTookLongerThanItsTimeout(): Promise<void> {
    await using launch = await RuntimeLaunchFixture.createAsync();
    const starter = await FinishedStarterFixture.prepareAsync(0, "The database is damaged.");
    const settings = new LaunchSettings(launch.dataDirectory, process.execPath, RuntimeEntry.entryPath, {}, process.platform, 1_000, 1);

    const exception = await Assert.throwsAsync(
      () => UpdateBarrierFixture.createLauncher(settings, RuntimeBuild.identity, starter).attachAsync("main", new ClientListenerFixture()), RuntimeExitedException);

    Assert.areEqual("The runtime exited while starting: The database is damaged.", exception.message);
    Assert.areEqual(1, starter.processIds.length);
  }

  @TestMethod
  public async connectsOnceTheRuntimeItWaitsForPublishesItsDiscovery(): Promise<void> {
    await using fake = await FakeRuntimeFixture.ownAsync();
    using reads = new FileReadsFixture(fake.dataDirectory.discoveryFile);
    const read = reads.waitForMoreAsync(1);
    const starter = new ScriptedStarterFixture("setInterval(() => {}, 1000);");
    const attaching = UpdateBarrierFixture.createLauncher(fake.createSettings(30_000), RuntimeServerFixture.IDENTITY, starter).attachAsync("main", new ClientListenerFixture());

    await read;
    await fake.publishAsync();
    const client = await attaching;
    const isConnected = client.isConnected;
    client.close();
    const processId = Number(starter.processIds[0]);
    process.kill(processId);

    Assert.isTrue(isConnected, "the publication wakes the launcher while the runtime it started still runs and the directory stays owned");
    Assert.isTrue(await RuntimeLaunchFixture.waitForExitAsync(processId));
  }

  @TestMethod
  public async startsTheRuntimeWhenItsDiscoveryIsPublishedWhileItsFirstReadIsStillReadingIt(): Promise<void> {
    await using fake = await FakeRuntimeFixture.ownAsync();
    const read = DiscoveryReader.readAsync.bind(DiscoveryReader);
    const first = mock.method(DiscoveryReader, "readAsync", (...values: Parameters<typeof read>) => read(...values).finally(() => fake.publishAsync()), { times: 1 });
    const starter = new ScriptedStarterFixture("setInterval(() => {}, 1000);");
    try {
      const client = await UpdateBarrierFixture.createLauncher(fake.createSettings(30_000), RuntimeServerFixture.IDENTITY, starter, () => {})
        .attachAsync("main", new ClientListenerFixture());
      client.close();

      Assert.areEqual(1, starter.processIds.length, "the launcher read no runtime, so it started one");
    }
    finally {
      first.mock.restore();
      await RuntimeLauncherTests.stopStartedProcessesAsync(starter);
    }
  }

  @TestMethod
  public async connectsOnceTheRuntimeItWaitsForPublishesItsDiscoveryThoughTheFoldersWatchNeverReportsIt(): Promise<void> {
    await using fake = await FakeRuntimeFixture.ownAsync();
    using _watches = WatchPatchFixture.quiet();
    using reads = new FileReadsFixture(fake.dataDirectory.discoveryFile);
    const read = reads.waitForMoreAsync(1);
    const starter = new ScriptedStarterFixture("setInterval(() => {}, 1000);");
    const logged: string[] = [];
    const attaching = UpdateBarrierFixture.createLauncher(fake.createSettings(30_000), RuntimeServerFixture.IDENTITY, starter, t => logged.push(t))
      .attachAsync("main", new ClientListenerFixture());

    await read;
    await fake.publishAsync();
    const client = await attaching;
    const isConnected = client.isConnected;
    client.close();
    const processId = Number(starter.processIds[0]);
    process.kill(processId);

    Assert.isTrue(isConnected, "a check tick finds the publication the watch missed");
    Assert.areEqual("[]", JSON.stringify(logged));
    Assert.isTrue(await RuntimeLaunchFixture.waitForExitAsync(processId));
  }

  @TestMethod
  public async connectsOnMacOSWithoutStartingOrClosingAWatchOfTheDiscoveryFolder(): Promise<void> {
    await using fake = await FakeRuntimeFixture.ownAsync();
    using watches = new WatchPatchFixture();
    using reads = new FileReadsFixture(fake.dataDirectory.discoveryFile);
    const read = reads.waitForMoreAsync(1);
    const starter = new ScriptedStarterFixture("setInterval(() => {}, 1000);");
    const logged: string[] = [];
    const attaching = UpdateBarrierFixture.createLauncher(fake.createSettings(30_000, 30_000, 30_000, RuntimeLauncherTests.MAC), RuntimeServerFixture.IDENTITY, starter, t => logged.push(t))
      .attachAsync("main", new ClientListenerFixture());

    await read;
    await fake.publishAsync();
    const client = await attaching;
    const isConnected = client.isConnected;
    client.close();
    const processId = Number(starter.processIds[0]);
    process.kill(processId);

    Assert.isTrue(isConnected, "a check tick finds the publication");
    Assert.areEqual("[]", JSON.stringify(watches.folders), "a macOS folder watch's close blocks the event loop while the system rebuilds its event stream");
    Assert.areEqual("[]", JSON.stringify(logged));
    Assert.isTrue(await RuntimeLaunchFixture.waitForExitAsync(processId));
  }

  @TestMethod
  public async connectsByCheckingTheDiscoveryWhenItsFolderCannotBeWatched(): Promise<void> {
    await using fake = await FakeRuntimeFixture.ownAsync();
    using _watches = new WatchPatchFixture(0);
    using reads = new FileReadsFixture(fake.dataDirectory.discoveryFile);
    const read = reads.waitForMoreAsync(1);
    const starter = new ScriptedStarterFixture("setInterval(() => {}, 1000);");
    const logged: string[] = [];
    const attaching = UpdateBarrierFixture.createLauncher(fake.createSettings(30_000, 30_000, 30_000, RuntimeLauncherTests.WATCHED), RuntimeServerFixture.IDENTITY, starter, t => logged.push(t))
      .attachAsync("main", new ClientListenerFixture());

    await read;
    await fake.publishAsync();
    const client = await attaching;
    const isConnected = client.isConnected;
    client.close();
    const processId = Number(starter.processIds[0]);
    process.kill(processId);

    Assert.isTrue(isConnected, "a check tick finds the publication though no watch runs");
    Assert.areEqual(1, logged.length);
    Assert.isTrue(logged[0]?.startsWith(`The folder ${fake.dataDirectory.discoveryFolder} could not be watched for changes, ` +
      "so the launcher checks it every 100 ms instead: Error: ENOSPC: System limit for number of file watchers reached") === true, String(logged[0]));
    Assert.isTrue(await RuntimeLaunchFixture.waitForExitAsync(processId));
  }

  @TestMethod
  public async connectsByCheckingTheDiscoveryOnceTheWatchFailsWhileItWaits(): Promise<void> {
    await using fake = await FakeRuntimeFixture.ownAsync();
    using watches = new WatchPatchFixture();
    using reads = new FileReadsFixture(fake.dataDirectory.discoveryFile);
    const read = reads.waitForMoreAsync(1);
    const starter = new ScriptedStarterFixture("setInterval(() => {}, 1000);");
    const logged: string[] = [];
    const attaching = UpdateBarrierFixture.createLauncher(fake.createSettings(30_000, 30_000, 30_000, RuntimeLauncherTests.WATCHED), RuntimeServerFixture.IDENTITY, starter, t => logged.push(t))
      .attachAsync("main", new ClientListenerFixture());

    await read;
    watches.fail(new Error("EPERM: operation not permitted, watch"));
    await fake.publishAsync();
    const client = await attaching;
    const isConnected = client.isConnected;
    client.close();
    const processId = Number(starter.processIds[0]);
    process.kill(processId);

    Assert.isTrue(isConnected, "a check tick finds the publication after the watch ended");
    Assert.areEqual(JSON.stringify([`The folder ${fake.dataDirectory.discoveryFolder} could not be watched for changes, ` +
      "so the launcher checks it every 100 ms instead: Error: EPERM: operation not permitted, watch"]), JSON.stringify(logged));
    Assert.areEqual(process.platform === "win32" ? fake.dataDirectory.root : fake.dataDirectory.discoveryFolder, watches.folders.join(","));
    Assert.isTrue(await RuntimeLaunchFixture.waitForExitAsync(processId));
  }

  private static async stopStartedProcessesAsync(starter: ScriptedStarterFixture): Promise<void> {
    for (const processId of starter.processIds) {
      process.kill(processId);
      Assert.isTrue(await RuntimeLaunchFixture.waitForExitAsync(processId));
    }
  }

  private static async writeThemeAsync(directory: DataDirectory, value: string): Promise<void> {
    const lock = OwnershipLock.acquire(directory);
    try {
      using database = await ShellDatabase.openAsync(lock, ShellMigrations.all);
      database.run("INSERT INTO setting_values (name, scope_name, scope_id, device, value) VALUES ('desktop.theme', '', '', '', ?) "
        + "ON CONFLICT (name, scope_name, scope_id, device) DO UPDATE SET value = excluded.value", value);
    }
    finally {
      lock.release();
    }
  }

  private static async startAndStopAsync(launch: RuntimeLaunchFixture, settings: LaunchSettings): Promise<void> {
    const client = await UpdateBarrierFixture.createLauncher(settings, RuntimeBuild.identity, launch.starter).attachAsync("main", new ClientListenerFixture());
    const processId = await launch.readProcessIdAsync();
    Assert.isFalse((await client.stopAsync(StopPolicy.IfIdle)).hasFailed);
    Assert.isTrue(await RuntimeLaunchFixture.waitForExitAsync(processId), "the runtime process exits");
  }

  private static async runWithHostAsync(test: (fixture: RuntimeHostFixture, settings: LaunchSettings) => Promise<void>): Promise<void> {
    await using fixture = await RuntimeHostFixture.createAsync();
    await test(fixture, new LaunchSettings(fixture.dataDirectory, process.execPath, RuntimeEntry.entryPath, {}, process.platform, 30_000, 5_000));
  }

  private static releasingStop(fake: FakeRuntimeFixture, stops: string[]): IMethodHandler {
    return {
      handleAsync: (context: RequestContext) => {
        stops.push(context.client);
        fake.release();
        return Promise.resolve(null);
      }
    };
  }

  private static async startWithoutLauncherAsync(launch: RuntimeLaunchFixture, source: string): Promise<RuntimeHost> {
    const folder = path.dirname(launch.dataDirectory.root);
    const module = path.join(folder, "notes.mjs");
    const declarations = path.join(folder, "declarations.json");
    await writeFile(module, source);
    await writeFile(declarations, JSON.stringify({
      formatVersion: 2,
      modules: [{ id: "notes", version: "0.0.1", displayName: "Notes", description: "Notes", dependencies: {}, runtimePackage: pathToFileURL(module).href, contributes: {} }]
    }));
    const startLog = path.join(launch.dataDirectory.logsFolder, "start-0f1e2d3c-4b5a-4968-8778-695a4b3c2d1e.log");
    await mkdir(launch.dataDirectory.logsFolder, { recursive: true });
    await writeFile(startLog, String.empty);
    await writeFile(`${startLog}.waiting`, String(spawnSync(process.execPath, ["-e", String.empty]).pid));
    return await RuntimeHost.startAsync(new RuntimeOptions(launch.dataDirectory, 30_000, new ServerSettings(), declarations, path.basename(startLog)), process.platform, process.env,
      ProcessPresence.create(process.platform));
  }

  private static owningStarter(fake: FakeRuntimeFixture, change: () => void): IProcessStarter & { starts: number } {
    return {
      starts: 0,
      async startAsync(): Promise<number> {
        this.starts++;
        change();
        await fake.ownAgainAsync();
        return process.pid;
      }
    };
  }

  private static async runWithFakeAsync(test: (fake: FakeRuntimeFixture) => Promise<void>, token?: string, endpoint?: string, processId?: number): Promise<void> {
    await using fake = await FakeRuntimeFixture.startAsync(token, endpoint, processId);
    await test(fake);
  }

  private static publish(file: string, text: string): void {
    writeFileSync(`${file}.part`, text);
    RenameRetryFixture.renameSync(`${file}.part`, file);
  }
}
