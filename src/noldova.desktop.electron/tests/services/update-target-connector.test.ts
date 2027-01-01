/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { Event, ShellEvents, UpdateProcess } from "@noldova/desktop.protocol";
import { DataDirectory, FolderCreation, LaunchTimedOutException, KeyFolderNotPrivateException, NoRuntimeException, OwnershipLock, RunningTerminalHost, RuntimeDiscovery } from "@noldova/desktop.runtime";
import { UpdateRefusedException, UpdateRuntimeNotFoundException, UpdateRuntimeNotReachedException, UpdateRuntimeStillStartingException, UpdateTargetConnector } from "@noldova/desktop.electron";

import { FakeProcessPresence } from "../fixtures/fake-process-presence.fixture.js";
import { FakeRuntimeConnection } from "../fixtures/fake-runtime-connection.fixture.js";
import { FakeRuntimeLauncher } from "../fixtures/fake-runtime-launcher.fixture.js";

@TestClass
export class UpdateTargetConnectorTests {
  private static readonly INSTALLATION: string = "/home/person/.config/Noldova Desktop Sample/installations/0123456789abcdef";
  private static readonly PROGRAM: string = "/home/person/Applications/Noldova Desktop Sample.AppImage";

  private readonly presence: FakeProcessPresence = new FakeProcessPresence();
  private readonly launched: string[] = [];
  private readonly waits: number[] = [];
  private hosts: readonly RunningTerminalHost[] = [];
  private hostsFailure: Error | null = null;
  private platform: string = "linux";
  private launcher: FakeRuntimeLauncher = new FakeRuntimeLauncher();
  private time: number = 0;
  private changes: number = 0;
  private resumptions: number = 0;
  private onWait: () => Promise<void> = () => Promise.resolve();

  @TestMethod
  public skipsADirectoryThatNoRuntimeOwns(): Promise<void> {
    return this.runAsync(async root => {
      const target = await this.create().connectAsync(root, () => this.change(), () => this.resume());

      Assert.isNull(target);
      Assert.areEqual(0, this.launched.length);
    });
  }

  @TestMethod
  public skipsADirectoryWhoseRuntimeRunsFromAnotherProgram(): Promise<void> {
    return this.runAsync(async root => {
      await UpdateTargetConnectorTests.publishAsync(root, "/opt/Other.AppImage");

      const target = await this.create().connectAsync(root, () => this.change(), () => this.resume());

      Assert.isNull(target);
      Assert.areEqual(0, this.launched.length);
    });
  }

  @TestMethod
  public connectsAsTheUpdateClientWithoutStartingOrTakingOverARuntime(): Promise<void> {
    return this.runAsync(async root => {
      await UpdateTargetConnectorTests.publishAsync(root, UpdateTargetConnectorTests.PROGRAM);
      const connection = new FakeRuntimeConnection();
      this.launcher = new FakeRuntimeLauncher(connection);

      const target = await this.create().connectAsync(root, () => this.change(), () => this.resume());

      Assert.isNotNull(target);
      Assert.areEqual(root, target.dataDirectory);
      Assert.areEqual(connection, target.connection);
      Assert.areEqual(JSON.stringify(new UpdateProcess(4242, 1500, 1501, "runtime").toJson()), JSON.stringify(target.runtime.toJson()));
      Assert.areEqual(JSON.stringify([root]), JSON.stringify(this.launched));
      Assert.areEqual(JSON.stringify(["attach update IfIdle"]), JSON.stringify(this.launcher.calls));
      Assert.areEqual(false, this.launcher.options[0]?.start);
      Assert.areEqual(false, this.launcher.options[0]?.takeOver);
      Assert.isFalse(connection.isClosed);
    });
  }

  @TestMethod
  public startsTheRuntimeOfADirectoryWhoseTerminalHostStillHoldsTerminals(): Promise<void> {
    return this.runAsync(async root => {
      this.hosts = [new RunningTerminalHost(UpdateTargetConnectorTests.PROGRAM, 4343, true)];
      const connection = new FakeRuntimeConnection();
      this.launcher = new FakeRuntimeLauncher(connection);
      this.launcher.onAttach = () => {
        const file = new DataDirectory(root).discoveryFile;
        mkdirSync(join(file, ".."), { recursive: true });
        writeFileSync(file, UpdateTargetConnectorTests.formatDiscovery(4242, UpdateTargetConnectorTests.PROGRAM));
      };

      const target = await this.create().connectAsync(root, () => this.change(), () => this.resume());

      Assert.areEqual(connection, target?.connection);
      Assert.areEqual(4242, target?.runtime.processId);
      Assert.areEqual(true, this.launcher.options[0]?.start);
      Assert.areEqual(false, this.launcher.options[0]?.takeOver);
    });
  }

  @TestMethod
  public refusesAnUpdateWhileAnotherCopyOwnsTheDirectoryOfThisCopiesTerminals(): Promise<void> {
    return this.runAsync(async root => {
      const directory = new DataDirectory(root);
      using _lock = OwnershipLock.acquire(directory);
      await UpdateTargetConnectorTests.publishAsync(root, "/opt/Other.AppImage");
      const other = new RunningTerminalHost("/opt/Other.AppImage", 4343, true);
      this.hosts = [other];
      const connect = () => this.create().connectAsync(root, () => this.change(), () => this.resume());
      Assert.isNull(await connect());
      this.hosts = [other, new RunningTerminalHost(UpdateTargetConnectorTests.PROGRAM, 4545, true)];

      const refused = await Assert.throwsAsync(connect, UpdateRefusedException);

      Assert.areEqual("Another copy of the app is using this folder. Close it before updating so this copy can stop its terminals.", refused.failure.message);
      Assert.areEqual(0, this.launched.length);
      Assert.isTrue(OwnershipLock.isOwned(directory));
    });
  }

  @TestMethod
  public startsForThisInstallationsSeparateHostWithoutTakingTheOtherCopiesTerminals(): Promise<void> {
    return this.runAsync(async root => {
      const directory = new DataDirectory(root);
      await mkdir(directory.discoveryFolder, { recursive: true });
      this.hosts = [new RunningTerminalHost("/opt/Other.AppImage", 4343, true), new RunningTerminalHost(UpdateTargetConnectorTests.PROGRAM, 4545, true)];
      const connection = new FakeRuntimeConnection();
      this.launcher = new FakeRuntimeLauncher(connection);
      this.launcher.onAttach = () => writeFileSync(directory.discoveryFile, UpdateTargetConnectorTests.formatDiscovery(4242, UpdateTargetConnectorTests.PROGRAM));

      const target = await this.create().connectAsync(root, () => this.change(), () => this.resume());

      Assert.areEqual(connection, target?.connection);
      Assert.areEqual(true, this.launcher.options[0]?.start);
      Assert.areEqual(false, this.launcher.options[0]?.takeOver);
    });
  }

  @TestMethod
  public leavesTerminalsOfAnotherVersionAloneExceptOnWindowsWhereTheInstallerWouldEndThem(): Promise<void> {
    return this.runAsync(async root => {
      const connect = () => this.create().connectAsync(root, () => this.change(), () => this.resume());
      for (const left of [new RunningTerminalHost(UpdateTargetConnectorTests.PROGRAM, 4343, false), new RunningTerminalHost(null, null, false)]) {
        this.hosts = [left];
        for (const platform of ["darwin", "linux"]) {
          this.platform = platform;
          Assert.isNull(await connect());
          await this.create().requireListedAsync(root, []);
        }
        this.platform = "win32";
        for (const refuse of [connect, () => this.create().requireListedAsync(root, [])]) {
          const refused = await Assert.throwsAsync(refuse, UpdateRefusedException);
          Assert.areEqual("Terminals of an earlier version may still be running. Restart the computer, then update.", refused.failure.message);
        }
      }
      this.hosts = [new RunningTerminalHost("/opt/Other.AppImage", 4343, false)];

      Assert.isNull(await connect());
      Assert.areEqual(0, this.launched.length);
    });
  }

  @TestMethod
  public refusesBeforeItConnectsWhenTheRunningCopyHasTerminalsOfAnotherVersionOnWindows(): Promise<void> {
    return this.runAsync(async root => {
      await UpdateTargetConnectorTests.publishAsync(root, UpdateTargetConnectorTests.PROGRAM);
      this.hosts = [new RunningTerminalHost(UpdateTargetConnectorTests.PROGRAM, 4343, false)];
      this.platform = "win32";

      await Assert.throwsAsync(() => this.create().connectAsync(root, () => this.change(), () => this.resume()), UpdateRefusedException);

      Assert.areEqual(0, this.launched.length);
    });
  }

  @TestMethod
  public requiresEachTerminalHostOfThisBuildAmongTheProcessesToWaitFor(): Promise<void> {
    return this.runAsync(async root => {
      this.hosts = [new RunningTerminalHost(UpdateTargetConnectorTests.PROGRAM, 4343, true), new RunningTerminalHost("/opt/Other.AppImage", 4545, true)];

      await this.create().requireListedAsync(root, [new UpdateProcess(4343, 1500, 1501, "terminal host")]);
      const refused = await Assert.throwsAsync(() => this.create().requireListedAsync(root, [new UpdateProcess(4242, 1500, 1501, "program")]), UpdateRefusedException);

      Assert.areEqual("A terminal was opened while the update was getting ready. Try again.", refused.failure.message);
    });
  }

  @TestMethod
  public refusesWhenItCannotTellWhichTerminalHostsRun(): Promise<void> {
    return this.runAsync(async root => {
      const connect = () => this.create().connectAsync(root, () => this.change(), () => this.resume());
      const require = () => this.create().requireListedAsync(root, []);
      for (const attempt of [connect, require]) {
        this.hostsFailure = new KeyFolderNotPrivateException(root, "others can open it", false);
        const refused = await Assert.throwsAsync(attempt, UpdateRefusedException);
        Assert.areEqual(this.hostsFailure.message, refused.failure.message);
        Assert.areEqual(this.hostsFailure, refused.cause);
        this.hostsFailure = new RangeError("no list");
        Assert.areEqual(this.hostsFailure, (await Assert.throwsAsync(attempt, UpdateRuntimeNotReachedException)).cause);
      }
      Assert.areEqual(0, this.launched.length);
    });
  }

  @TestMethod
  public refusesAFolderThatIsNotPrivateBeforeItReadsTheDiscoveryThere(): Promise<void> {
    return this.runAsync(async root => {
      const discovery = new DataDirectory(root).discoveryFile;
      await mkdir(join(discovery, ".."), { recursive: true });
      await writeFile(discovery, "{");
      this.hostsFailure = new KeyFolderNotPrivateException(root, "others can open it", false);

      const refused = await Assert.throwsAsync(() => this.create().connectAsync(root, () => this.change(), () => this.resume()), UpdateRefusedException);

      Assert.areEqual(this.hostsFailure, refused.cause);
    });
  }

  @TestMethod
  public findsNoTerminalHostInADirectoryWithoutOneByItself(): Promise<void> {
    return this.runAsync(async root => {
      const connector = new UpdateTargetConnector(UpdateTargetConnectorTests.INSTALLATION, () => UpdateTargetConnectorTests.INSTALLATION, () => this.launcher, this.presence,
        () => this.time, () => Promise.resolve());

      Assert.isNull(await connector.connectAsync(root, () => this.change(), () => this.resume()));
    });
  }

  @TestMethod
  public skipsADirectoryWhoseTerminalHostRunsFromAnotherProgram(): Promise<void> {
    return this.runAsync(async root => {
      this.hosts = [new RunningTerminalHost("/opt/Other.AppImage", 4343, true)];

      const target = await this.create().connectAsync(root, () => this.change(), () => this.resume());

      Assert.isNull(target);
      Assert.areEqual(0, this.launched.length);
    });
  }

  @TestMethod
  public reportsAChangeOnEachWorkEventTheEndOfAnUpdateAndBothWhenTheRuntimeDisconnects(): Promise<void> {
    return this.runAsync(async root => {
      await UpdateTargetConnectorTests.publishAsync(root, UpdateTargetConnectorTests.PROGRAM);
      await this.create().connectAsync(root, () => this.change(), () => this.resume());

      this.launcher.listener?.onEvent(new Event(ShellEvents.updating, null));
      const afterOtherEvent = this.changes;
      this.launcher.listener?.onEvent(new Event(ShellEvents.work, { descriptions: [], sequence: 1 }));
      const afterWork = this.changes;
      const resumedByOthers = this.resumptions;
      this.launcher.listener?.onEvent(new Event(ShellEvents.updateEnded, null));
      const afterEnd = [this.changes, this.resumptions].join();
      this.launcher.listener?.onDisconnected(null);

      Assert.areEqual(0, afterOtherEvent);
      Assert.areEqual(1, afterWork);
      Assert.areEqual(2, this.changes);
      Assert.areEqual(0, resumedByOthers);
      Assert.areEqual("1,1", afterEnd);
      Assert.areEqual(2, this.resumptions);
    });
  }

  @TestMethod
  public waitsForTheRuntimeOfAnOwnedDirectoryToPublishItselfAndConnects(): Promise<void> {
    return this.runAsync(async root => {
      using _lock = OwnershipLock.acquire(new DataDirectory(root));
      const connection = new FakeRuntimeConnection();
      this.launcher = new FakeRuntimeLauncher(connection);
      this.onWait = () => UpdateTargetConnectorTests.publishAsync(root, UpdateTargetConnectorTests.PROGRAM);

      const target = await this.create().connectAsync(root, () => this.change(), () => this.resume());

      Assert.areEqual(connection, target?.connection);
      Assert.areEqual(JSON.stringify([250]), JSON.stringify(this.waits));
    });
  }

  @TestMethod
  public skipsAnOwnedDirectoryWhoseRuntimeEndsBeforeItPublishesItself(): Promise<void> {
    return this.runAsync(async root => {
      const lock = OwnershipLock.acquire(new DataDirectory(root));
      this.onWait = () => {
        lock[Symbol.dispose]();
        return Promise.resolve();
      };

      const target = await this.create().connectAsync(root, () => this.change(), () => this.resume());

      Assert.isNull(target);
      Assert.areEqual(JSON.stringify([250]), JSON.stringify(this.waits));
      Assert.areEqual(0, this.launched.length);
    });
  }

  @TestMethod
  public failsWhenTheRuntimeOfAnOwnedDirectoryIsStillStartingAfterFifteenSeconds(): Promise<void> {
    return this.runAsync(async root => {
      using _lock = OwnershipLock.acquire(new DataDirectory(root));

      const failure = await Assert.throwsAsync(() => this.create().connectAsync(root, () => this.change(), () => this.resume()), UpdateRuntimeStillStartingException);

      Assert.areEqual(`The runtime of ${root} was still starting, so it couldn't be stopped for the update.`, failure.message);
      Assert.areEqual(15_000, this.waits.reduce((total, t) => total + t, 0));
      Assert.areEqual(0, this.launched.length);
    });
  }

  @TestMethod
  public skipsARuntimeThatStoppedBeforeItConnected(): Promise<void> {
    return this.runAsync(async root => {
      await UpdateTargetConnectorTests.publishAsync(root, UpdateTargetConnectorTests.PROGRAM);
      this.launcher = new FakeRuntimeLauncher(new NoRuntimeException(root));

      const target = await this.create().connectAsync(root, () => this.change(), () => this.resume());

      Assert.isNull(target);
    });
  }

  @TestMethod
  public explainsARuntimeItCannotReach(): Promise<void> {
    return this.runAsync(async root => {
      await UpdateTargetConnectorTests.publishAsync(root, UpdateTargetConnectorTests.PROGRAM);
      const cause = new LaunchTimedOutException();
      this.launcher = new FakeRuntimeLauncher(cause);

      const failure = await Assert.throwsAsync(() => this.create().connectAsync(root, () => this.change(), () => this.resume()), UpdateRuntimeNotReachedException);

      Assert.areEqual(`Noldova Desktop Sample couldn't reach the runtime of ${root} to stop it for the update.`, failure.message);
      Assert.areEqual(cause, failure.cause);
    });
  }

  @TestMethod
  public explainsADiscoveryItCannotRead(): Promise<void> {
    return this.runAsync(async root => {
      const discovery = new DataDirectory(root).discoveryFile;
      await mkdir(join(discovery, ".."), { recursive: true });
      await writeFile(discovery, "{");

      const failure = await Assert.throwsAsync(() => this.create().connectAsync(root, () => this.change(), () => this.resume()), UpdateRuntimeNotReachedException);

      Assert.areEqual(`Noldova Desktop Sample couldn't reach the runtime of ${root} to stop it for the update.`, failure.message);
      Assert.areEqual(0, this.launched.length);
    });
  }

  @TestMethod
  public closesTheConnectionWhenTheRuntimeCannotBeIdentified(): Promise<void> {
    return this.runAsync(async root => {
      await UpdateTargetConnectorTests.publishAsync(root, UpdateTargetConnectorTests.PROGRAM);
      const unstamped = new FakeRuntimeConnection();
      const unpublished = new FakeRuntimeConnection();
      this.launcher = new FakeRuntimeLauncher(unstamped, unpublished);
      this.presence.isStamping = false;

      const first = await Assert.throwsAsync(() => this.create().connectAsync(root, () => this.change(), () => this.resume()), UpdateRuntimeNotFoundException);
      this.presence.isStamping = true;
      this.launcher.onAttach = () => rmSync(new DataDirectory(root).discoveryFile);
      const second = await Assert.throwsAsync(() => this.create().connectAsync(root, () => this.change(), () => this.resume()), UpdateRuntimeNotFoundException);

      const reason = `The runtime of ${root} could not be identified, so it can't be verified to stop for the update.`;
      Assert.areEqual(reason, first.message);
      Assert.areEqual(reason, second.message);
      Assert.isTrue(unstamped.isClosed);
      Assert.isTrue(unpublished.isClosed);
    });
  }

  private change(): void {
    this.changes += 1;
  }

  private resume(): void {
    this.resumptions += 1;
  }

  private create(): UpdateTargetConnector {
    return new UpdateTargetConnector(UpdateTargetConnectorTests.INSTALLATION,
      t => t === UpdateTargetConnectorTests.PROGRAM ? UpdateTargetConnectorTests.INSTALLATION : "/home/person/.config/Noldova Desktop Sample/installations/fedcba9876543210", t => {
        this.launched.push(t.root);
        return this.launcher;
      }, this.presence, () => this.time, async t => {
        this.waits.push(t);
        this.time += t;
        await this.onWait();
      }, () => Object.isNull(this.hostsFailure) ? Promise.resolve(this.hosts) : Promise.reject(this.hostsFailure), this.platform);
  }

  private static async publishAsync(root: string, program: string): Promise<void> {
    const file = new DataDirectory(root).discoveryFile;
    await mkdir(join(file, ".."), { recursive: true });
    await writeFile(file, UpdateTargetConnectorTests.formatDiscovery(4242, program));
  }

  private static formatDiscovery(processId: number, program: string): string {
    return JSON.stringify(new RuntimeDiscovery("127.0.0.1:52000", "capability-token", processId, program, "0.0.1", 1, "build-fingerprint").toJson());
  }

  private async runAsync(action: (root: string) => Promise<void>): Promise<void> {
    const root = await FolderCreation.createTemporaryAsync("nol-update-target-");
    try {
      await action(root);
    }
    finally {
      await rm(root, { recursive: true, force: true });
    }
  }
}
