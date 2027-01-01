/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { rename, symlink } from "node:fs/promises";
import path from "node:path";
import { setImmediate } from "node:timers/promises";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import {
  BuildIdentity, Event, Failure, FailureCode, PreShellData, QualifiedName, Response, RunningWork, RuntimeHandover, ShellEvents, ShellMethods, StopPolicy, StopRequest,
  UpdateAnnouncement, UpdateProcess, UpdateSaved
} from "@noldova/desktop.protocol";
import {
  ChildProcessStarter,
  ConnectionClosedException,
  ConnectionRefusedException,
  DataDirectory,
  EndpointRefusedException,
  Installation,
  KeyFolderNotPrivateException,
  LaunchLimitReachedException,
  LaunchSettings,
  LaunchTimedOutException,
  LeftoverRuntime,
  PeerAccountException,
  PreShellDataFoundException,
  RuntimeBuild,
  RuntimeEntry,
  RuntimeHandoverException,
  RuntimeLauncher,
  StartExplanation,
  StopTimedOutException,
  UpdateBarrierStatus,
  UpdateInProgressException,
  WorkInProgressException
} from "@noldova/desktop.runtime";
import { TemporaryFolderFixture } from "@noldova/desktop.runtime/testing";
import { type IRuntimeLauncher, RuntimeStartup, type StartupState } from "@noldova/desktop.electron";

import { Condition } from "../fixtures/condition.fixture.js";
import { FakeClock } from "../fixtures/fake-clock.fixture.js";
import { FakeRuntimeConnection } from "../fixtures/fake-runtime-connection.fixture.js";
import { FakeRuntimeLauncher } from "../fixtures/fake-runtime-launcher.fixture.js";
import { FakeUpdateHost } from "../fixtures/fake-update-host.fixture.js";
import { PlatformFixture } from "../fixtures/platform.fixture.js";

@TestClass
export class RuntimeStartupTests {
  private static readonly HANDOVER: RuntimeHandover = new RuntimeHandover(new BuildIdentity("2.0.0", 1, "newer"), "/opt/noldova-desktop/noldova-desktop");
  private static readonly WAIT_INTERVAL: number = 2000;
  private static readonly LEFTOVER: LeftoverRuntime = new LeftoverRuntime(new UpdateProcess(4100, 1, 2, "runtime"), "/opt/app");
  private static readonly INVALID: Failure = new Failure(FailureCode.InvalidMessage, "A frame is not a valid message.");

  private readonly published: string[] = [];
  private readonly handedOver: string[] = [];
  private readonly events: string[] = [];
  private readonly logged: string[] = [];
  private readonly shown: string[] = [];
  private readonly clock: FakeClock = new FakeClock();
  private readonly updates: FakeUpdateHost = new FakeUpdateHost();

  @TestMethod
  public async quittingDuringACheckWithdrawsPermissionToMigrateOnce(): Promise<void> {
    const launcher = new FakeRuntimeLauncher();
    const startup = this.create(launcher);
    let cancellations = 0;
    launcher.onListening = listener => {
      listener.onStartProgress?.("Checking the copy of your data", "1 min", () => {
        cancellations++;
      });
      startup.close();
      startup.close();
    };
    await startup.startAsync();
    Assert.areEqual(1, cancellations);
  }

  @TestMethod
  public async reservesTheUpdateExplanationBeforeShowingIt(): Promise<void> {
    const launcher = new FakeRuntimeLauncher();
    const startup = this.create(launcher);
    const description = "Updating your data";
    const text = "Your files are kept.";
    launcher.onListening = listener => {
      listener.onStartProgress?.(description, "2 s", undefined, new StartExplanation(text, false));
      Assert.areEqual(JSON.stringify([description, "2 s", String.empty, text]), JSON.stringify(startup.current.details));
      listener.onStartProgress?.(description, "3 s", undefined, new StartExplanation(text, true));
      Assert.areEqual(JSON.stringify([description, "3 s", text]), JSON.stringify(startup.current.details));
    };
    await startup.startAsync();
  }

  @TestMethod
  public async onlyTheAttachingRuntimeCanDescribeStartup(): Promise<void> {
    const launcher = new FakeRuntimeLauncher();
    const startup = this.create(launcher);
    launcher.onListening = listener => {
      listener.onStartProgress?.("Checking the backup…", "1 s");
      Assert.areEqual("Checking the backup…", startup.current.details[0]);
    };
    await startup.startAsync();
    launcher.listener?.onStartProgress?.("Updating the database…", "2 s");
    Assert.areEqual("Ready", startup.current.kind);
  }

  @TestMethod
  public async attachesAndReportsTheWindowReady(): Promise<void> {
    const launcher = new FakeRuntimeLauncher();
    const startup = this.create(launcher);

    Assert.areEqual("Connecting", startup.current.kind);
    await startup.startAsync();

    Assert.areEqual(JSON.stringify(["attach main IfIdle"]), JSON.stringify(launcher.calls));
    Assert.areEqual(JSON.stringify(["Connecting", "Ready"]), JSON.stringify(this.published));
    Assert.areEqual(JSON.stringify({ kind: "Ready", details: [] }), JSON.stringify(startup.current.toJson()));
  }

  @TestMethod
  public async showsDataFromBeforeTheShellAndMovesItAsideOnRequest(): Promise<void> {
    const launcher = new FakeRuntimeLauncher(new PreShellDataFoundException(new PreShellData("/data/old")));
    const startup = this.create(launcher);

    await startup.startAsync();
    Assert.areEqual(JSON.stringify({ kind: "PreShellData", details: ["/data/old"] }), JSON.stringify(startup.current.toJson()));
    Assert.isTrue(await startup.actAsync("moveAside"));

    Assert.areEqual(JSON.stringify(["attach main IfIdle", "moveAside main IfIdle"]), JSON.stringify(launcher.calls));
    Assert.areEqual("Ready", startup.current.kind);
  }

  @TestMethod
  public async saysThatAnEarlierRuntimeIsStillClosingUntilItIsGoneOrTheStartNamesAnOperation(): Promise<void> {
    const launcher = new FakeRuntimeLauncher();
    const startup = this.create(launcher);
    const kinds: string[] = [];
    launcher.onListening = listener => {
      for (const act of [
        () => listener.onClosing?.(true),
        () => listener.onClosing?.(false),
        () => listener.onClosing?.(true),
        () => listener.onStartProgress?.("Copying your data", "1 s")
      ]) {
        act();
        kinds.push(startup.current.kind);
      }
    };

    await startup.startAsync();
    launcher.listener?.onClosing?.(true);

    Assert.areEqual("Closing,Connecting,Closing,Connecting", kinds.join());
    Assert.areEqual("Ready", startup.current.kind);
  }

  @TestMethod
  public async endsTheRuntimeThatDoesNotAnswerOnlyWhenThePersonChoosesToAndThenOpens(): Promise<void> {
    const launcher = new FakeRuntimeLauncher(new LaunchLimitReachedException(60_000, RuntimeStartupTests.LEFTOVER));
    const startup = this.create(launcher);

    await startup.startAsync();
    Assert.areEqual(JSON.stringify({ kind: "LeftoverRuntime", details: ["Process 4100 (app)", "/opt/app"] }), JSON.stringify(startup.current.toJson()));
    Assert.isTrue(this.logged.includes("The person is asked whether to end the runtime that did not answer: process 4100, /opt/app"));
    Assert.isFalse(await startup.actAsync("retry"));
    Assert.isTrue(await startup.actAsync("endLeftover"));

    Assert.areEqual(JSON.stringify(["attach main IfIdle", "endLeftover 4100", "attach main IfIdle"]), JSON.stringify(launcher.calls));
    Assert.areEqual("Ready", startup.current.kind);
    Assert.isFalse(await startup.actAsync("endLeftover"));
    Assert.isFalse(await startup.actAsync("cancel"));
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async offersNoButtonOnceTheRuntimeCouldNotBeEnded(isFailed: boolean): Promise<void> {
    const launcher = new FakeRuntimeLauncher(new LaunchLimitReachedException(60_000, RuntimeStartupTests.LEFTOVER));
    launcher.onEndLeftover = () => isFailed ? Promise.reject(new Error("still running")) : Promise.resolve(false);
    const startup = this.create(launcher);

    await startup.startAsync();
    Assert.isTrue(await startup.actAsync("endLeftover"));

    Assert.areEqual(JSON.stringify({ kind: "LeftoverRuntime", details: [] }), JSON.stringify(startup.current.toJson()));
    Assert.isFalse(await startup.actAsync("endLeftover"));
    Assert.areEqual(isFailed, this.logged.includes("The runtime that did not answer could not be ended: Error: still running"));
    Assert.areEqual(1, launcher.calls.filter(t => t.startsWith("endLeftover")).length);
  }

  @TestMethod
  public async leavesTheRuntimeRunningAndQuitsWhenThePersonCancels(): Promise<void> {
    const launcher = new FakeRuntimeLauncher(new LaunchLimitReachedException(60_000));
    const startup = this.create(launcher);

    await startup.startAsync();
    Assert.areEqual(0, startup.current.details.length);
    Assert.isTrue(await startup.actAsync("cancel"));

    Assert.areEqual(JSON.stringify(["attach main IfIdle"]), JSON.stringify(launcher.calls));
    Assert.areEqual(1, this.updates.quitCount);
  }

  @TestMethod
  public async opensNothingWhenTheAppQuitsWhileTheRuntimeIsEnded(): Promise<void> {
    const launcher = new FakeRuntimeLauncher(new LaunchLimitReachedException(60_000, RuntimeStartupTests.LEFTOVER));
    const startup = this.create(launcher);
    launcher.onEndLeftover = () => {
      startup.close();
      return Promise.resolve(true);
    };

    await startup.startAsync();
    await startup.actAsync("endLeftover");

    Assert.areEqual(JSON.stringify(["attach main IfIdle", "endLeftover 4100"]), JSON.stringify(launcher.calls));
  }

  @TestMethod
  public async stopsAnOlderBuildsWorkWhenThePersonChoosesTo(): Promise<void> {
    const launcher = new FakeRuntimeLauncher(new WorkInProgressException(new RunningWork(["A reply"])));
    const startup = this.create(launcher);

    await startup.startAsync();
    Assert.areEqual(JSON.stringify({ kind: "WorkInProgress", details: ["A reply"] }), JSON.stringify(startup.current.toJson()));
    Assert.isTrue(await startup.actAsync("stopWork"));

    Assert.areEqual(JSON.stringify(["attach main IfIdle", "attach main StopWork"]), JSON.stringify(launcher.calls));
    Assert.areEqual("Ready", startup.current.kind);
  }

  @TestMethod
  public async quittingAfterWaitingForWorkCancelsTheNewRuntimesCheck(): Promise<void> {
    const busy = new WorkInProgressException(new RunningWork(["A reply"]));
    const launcher = new FakeRuntimeLauncher(busy, busy);
    const startup = this.create(launcher);
    await startup.startAsync();
    const waiting = startup.actAsync("wait");
    await Condition.waitAsync(() => this.clock.pending > 0);
    let cancellations = 0;
    launcher.onListening = listener => {
      listener.onStartProgress?.(String.empty, String.empty);
      Assert.areEqual("WaitingForWork", startup.current.kind);
      listener.onClosing?.(true);
      Assert.areEqual("WaitingForWork", startup.current.kind);
      listener.onStartProgress?.("Copying your data", "1 min");
      Assert.areEqual("Connecting", startup.current.kind);
      Assert.areEqual("Copying your data,1 min", startup.current.details.join(","));
      listener.onStartProgress?.("Checking the copy of your data", "3 min", () => {
        cancellations++;
      });
      Assert.areEqual("Connecting", startup.current.kind);
      Assert.areEqual("Checking the copy of your data,3 min", startup.current.details.join(","));
      startup.close();
    };
    this.clock.advance(RuntimeStartupTests.WAIT_INTERVAL);
    Assert.isTrue(await waiting);
    Assert.areEqual(1, cancellations);
  }

  @TestMethod
  public async waitsForAnOlderBuildsWorkToFinish(): Promise<void> {
    const busy = (): WorkInProgressException => new WorkInProgressException(new RunningWork(["A reply", "A command"]));
    const launcher = new FakeRuntimeLauncher(busy(), busy(), busy());
    const startup = this.create(launcher);

    await startup.startAsync();
    const waiting = startup.actAsync("wait");
    for (let pause = 0; pause < 2; pause++) {
      await Condition.waitAsync(() => this.clock.pending > 0);
      this.clock.advance(RuntimeStartupTests.WAIT_INTERVAL);
    }

    Assert.isTrue(await waiting);
    Assert.areEqual(JSON.stringify([2000, 2000]), JSON.stringify(this.clock.waits));
    Assert.areEqual(4, launcher.calls.length);
    Assert.isTrue(launcher.calls.every(t => t === "attach main IfIdle"));
    Assert.areEqual(JSON.stringify(["Connecting", "WorkInProgress", "Connecting", "WaitingForWork", "WaitingForWork", "Ready"]), JSON.stringify(this.published));
  }

  @TestMethod
  public async attachesOnceWhenThePersonAnswersAgainWhileWaitingAttaches(): Promise<void> {
    const attached = Promise.withResolvers<FakeRuntimeConnection>();
    const launcher = new FakeRuntimeLauncher(new WorkInProgressException(new RunningWork(["A reply"])), attached.promise);
    const startup = this.create(launcher);

    await startup.startAsync();
    const waiting = startup.actAsync("wait");
    const waitsAgain = await startup.actAsync("wait");
    const stops = await startup.actAsync("stopWork");
    attached.resolve(new FakeRuntimeConnection());

    Assert.isTrue(await waiting);
    Assert.isFalse(waitsAgain);
    Assert.isFalse(stops);
    Assert.areEqual(JSON.stringify(["attach main IfIdle", "attach main IfIdle"]), JSON.stringify(launcher.calls));
    Assert.areEqual("Ready", startup.current.kind);
  }

  @TestMethod
  public async closesAConnectionItReplacesAndIgnoresThatConnectionsEnd(): Promise<void> {
    const replaced = new FakeRuntimeConnection();
    const live = new FakeRuntimeConnection();
    const launcher = new FakeRuntimeLauncher(replaced, live);
    const startup = this.create(launcher);

    await startup.startAsync();
    await startup.startAsync();
    launcher.listeners[0]?.onDisconnected(null);
    await setImmediate();

    Assert.isTrue(replaced.isClosed);
    Assert.isFalse(live.isClosed);
    Assert.isTrue(startup.connection === live);
    Assert.areEqual(2, launcher.calls.length);
    Assert.areEqual("Ready", startup.current.kind);
    launcher.listeners[1]?.onDisconnected(null);
    await setImmediate();
    Assert.areEqual(3, launcher.calls.length);
  }

  @TestMethod
  public async stopsWaitingWhenWaitingEndsInAnotherRefusal(): Promise<void> {
    const launcher = new FakeRuntimeLauncher(new WorkInProgressException(new RunningWork(["A reply"])), new StopTimedOutException());
    const startup = this.create(launcher);

    await startup.startAsync();
    await startup.actAsync("wait");

    Assert.areEqual(JSON.stringify({ kind: "Failed", details: ["The other build's runtime did not stop in time."] }), JSON.stringify(startup.current.toJson()));
  }

  @TestMethod
  public async stopsWaitingWhenTheApplicationCloses(): Promise<void> {
    const launcher = new FakeRuntimeLauncher(new WorkInProgressException(new RunningWork(["A reply"])), new WorkInProgressException(new RunningWork(["A reply"])));
    const startup = this.create(launcher);

    await startup.startAsync();
    const waiting = startup.actAsync("wait");
    await setImmediate();
    startup.close();

    Assert.isTrue(await waiting);
    Assert.areEqual(0, this.clock.pending);
    Assert.areEqual(2, launcher.calls.length);
  }

  @TestMethod
  public async passesOnAWaitThatFailsWhileOpen(): Promise<void> {
    const busy = (): WorkInProgressException => new WorkInProgressException(new RunningWork(["A reply"]));
    const startup = this.create(new FakeRuntimeLauncher(busy(), busy()), false, () => Promise.reject(new RangeError("The timer failed.")));

    await startup.startAsync();
    const failure = await Assert.throwsAsync(() => startup.actAsync("wait"), RangeError);

    Assert.areEqual("The timer failed.", failure.message);
  }

  @TestMethod
  public async offersToTryAgainAfterAFailedLaunchOrConnection(): Promise<void> {
    const launcher = new FakeRuntimeLauncher(new LaunchTimedOutException(), new ConnectionRefusedException(new Failure(FailureCode.Unavailable, "The runtime refused the connection.")));
    const startup = this.create(launcher);

    await startup.startAsync();
    Assert.areEqual(JSON.stringify({ kind: "Failed", details: ["The runtime did not start in time."] }), JSON.stringify(startup.current.toJson()));
    Assert.isTrue(await startup.actAsync("retry"));
    Assert.areEqual("The runtime refused the connection.", startup.current.details[0]);
    Assert.isTrue(await startup.actAsync("retry"));

    Assert.areEqual("Ready", startup.current.kind);
    Assert.areEqual(
      JSON.stringify([
        "The runtime could not be started or reached, so the window offers to try again: The runtime did not start in time.",
        "The runtime could not be started or reached, so the window offers to try again: The runtime refused the connection."
      ]),
      JSON.stringify(this.logged));
  }

  @TestMethod
  public async saysWhyAConnectionWasRefusedForItsAddressOrAccount(): Promise<void> {
    const errors = [new EndpointRefusedException("tcp://127.0.0.1:4100"), new PeerAccountException("Another account.")];
    const startup = this.create(new FakeRuntimeLauncher(...errors));

    await startup.startAsync();
    const first = startup.current.toJson();
    await startup.actAsync("retry");

    Assert.areEqual(JSON.stringify(errors.map(t => ({ kind: "Failed", details: [t.message] }))), JSON.stringify([first, startup.current.toJson()]));
  }

  @TestMethod
  @TestData(false, "KeyFolderNotPrivate")
  @TestData(true, "KeyFolderOfAnotherAccount")
  public async namesTheFolderThatCannotBeKeptPrivateAndShowsIt(isOfAnotherAccount: boolean, kind: string): Promise<void> {
    const error = new KeyFolderNotPrivateException("/Volumes/Shared/data", "its rights stayed 777", isOfAnotherAccount);
    const startup = this.create(new FakeRuntimeLauncher(error, new LaunchTimedOutException()));

    await startup.startAsync();
    const state = startup.current.toJson();
    const isRetried = await startup.actAsync("retry");
    const isShown = await startup.actAsync("showFolder");

    Assert.areEqual(JSON.stringify({ kind, details: ["/Volumes/Shared/data"] }), JSON.stringify(state));
    Assert.isFalse(isRetried);
    Assert.isTrue(isShown);
    Assert.areEqual("/Volumes/Shared/data", this.shown.join());
    Assert.areEqual(`${error.message} What the check found: its rights stayed 777`, this.logged.join());
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  public async namesTheFolderThatOnlyTheStartedRuntimeRefused(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(path.join(folder.path, "data"));
    const settings = new LaunchSettings(directory, process.execPath, RuntimeEntry.entryPath, { ...process.env }, process.platform);
    const startup = this.create(new RuntimeLauncher(settings, RuntimeBuild.identity, new Installation(path.join(folder.path, "installation"), () => Promise.resolve(false)), () => undefined, {
      startAsync: async (executable, launchArguments, environment, errorFile) => {
        await rename(directory.discoveryFolder, `${directory.discoveryFolder}-moved`);
        await symlink(`${directory.discoveryFolder}-moved`, directory.discoveryFolder);
        return await new ChildProcessStarter().startAsync(executable, launchArguments, environment, errorFile);
      }
    }));

    await startup.startAsync();
    const isRetried = await startup.actAsync("retry");
    const isShown = await startup.actAsync("showFolder");

    Assert.areEqual(JSON.stringify({ kind: "KeyFolderNotPrivate", details: [directory.root] }), JSON.stringify(startup.current.toJson()));
    Assert.areEqual("false,true", [isRetried, isShown].join());
    Assert.areEqual(directory.root, this.shown.join());
  }

  @TestMethod
  public async takesShowFolderAlsoWhereNothingCanShowIt(): Promise<void> {
    const launcher = new FakeRuntimeLauncher(new KeyFolderNotPrivateException("/Volumes/Shared/data", "its rights stayed 777", false));
    const startup = new RuntimeStartup(launcher, () => undefined, () => false, RuntimeStartupTests.WAIT_INTERVAL, () => undefined, () => undefined, () => this.clock.now(),
      (t, signal) => this.clock.waitAsync(t, signal), this.updates);

    await startup.startAsync();

    Assert.isTrue(await startup.actAsync("showFolder"));
    Assert.areEqual("KeyFolderNotPrivate", startup.current.kind);
  }

  @TestMethod
  public async handsOverToANewerBuildOrSaysOneIsRunning(): Promise<void> {
    const handingOver = this.create(new FakeRuntimeLauncher(new RuntimeHandoverException(RuntimeStartupTests.HANDOVER)), true);
    const showing = this.create(new FakeRuntimeLauncher(new RuntimeHandoverException(RuntimeStartupTests.HANDOVER)));

    await handingOver.startAsync();
    await showing.startAsync();

    Assert.areEqual("Connecting", handingOver.current.kind);
    Assert.areEqual(JSON.stringify({ kind: "NewerBuild", details: ["2.0.0"] }), JSON.stringify(showing.current.toJson()));
    Assert.areEqual(JSON.stringify(["2.0.0", "2.0.0"]), JSON.stringify(this.handedOver));
  }

  @TestMethod
  public async refusesActionsThatDoNotFitTheCurrentState(): Promise<void> {
    const launcher = new FakeRuntimeLauncher(new PreShellDataFoundException(new PreShellData("/data/old")));
    const startup = this.create(launcher);

    await startup.startAsync();

    for (const action of ["stopWork", "wait", "retry", "quit", 1])
      Assert.isFalse(await startup.actAsync(action));
    Assert.areEqual(1, launcher.calls.length);
  }

  @TestMethod
  public async logsAnUnexpectedFailureInFullAndOffersToTryAgain(): Promise<void> {
    const launcher = new FakeRuntimeLauncher(new TypeError("A defect."));
    const startup = this.create(launcher);

    await startup.startAsync();
    const failed = startup.current.toJson();
    Assert.isTrue(await startup.actAsync("retry"));

    Assert.areEqual(JSON.stringify({ kind: "Failed", details: ["TypeError: A defect."] }), JSON.stringify(failed));
    Assert.areEqual(1, this.logged.length);
    Assert.isTrue(String(this.logged[0]).startsWith("The runtime could not be started or reached, so the window offers to try again: TypeError: A defect.\n    at "));
    Assert.areEqual("Ready", startup.current.kind);
    Assert.areEqual(2, launcher.calls.length);
  }

  @TestMethod
  public async reconnectsWhenTheRuntimeDisconnects(): Promise<void> {
    const launcher = new FakeRuntimeLauncher();
    const startup = this.create(launcher);

    await startup.startAsync();
    launcher.listener?.onEvent(new Event(new QualifiedName("notes", "changed"), null));
    launcher.listener?.onDisconnected(new Failure(FailureCode.FrameTooLarge, "A frame exceeds the maximum length of 16777216 characters."));
    await setImmediate();

    Assert.areEqual(2, launcher.calls.length);
    Assert.areEqual("Ready", startup.current.kind);
    Assert.areEqual(JSON.stringify(["notes.changed"]), JSON.stringify(this.events));
    Assert.areEqual(
      JSON.stringify(["The main process ended its connection to the runtime, so it connects again (FrameTooLarge): A frame exceeds the maximum length of 16777216 characters."]),
      JSON.stringify(this.logged));
  }

  @TestMethod
  public async logsEachEndTheRuntimeMadeAndConnectsAgain(): Promise<void> {
    const launcher = new FakeRuntimeLauncher();
    const startup = this.create(launcher);

    await startup.startAsync();
    launcher.listener?.onDisconnected(null);
    await setImmediate();
    const once = [...this.logged];
    await this.endSoonAsync(launcher, null);

    const line = "The runtime ended its connection to the main process, so the main process connects again.";
    Assert.areEqual(JSON.stringify([line]), JSON.stringify(once));
    Assert.areEqual(JSON.stringify([line, line]), JSON.stringify(this.logged));
    Assert.areEqual("Ready", startup.current.kind);
    Assert.areEqual(3, launcher.calls.length);
  }

  @TestMethod
  public async waitsLongerBeforeEachReconnectionWhileConnectionsEndSoonAfterConnecting(): Promise<void> {
    const launcher = new FakeRuntimeLauncher();
    const startup = this.create(launcher);

    await startup.startAsync();
    for (const delay of [0, 1000, 2000, 4000, 8000]) {
      launcher.listener?.onDisconnected(RuntimeStartupTests.INVALID);
      await setImmediate();
      if (delay > 0) {
        this.clock.advance(delay - 1);
        await setImmediate();
        Assert.areEqual("Connecting", startup.current.kind);
        this.clock.advance(1);
        await setImmediate();
      }
      Assert.areEqual("Ready", startup.current.kind);
    }

    Assert.areEqual(JSON.stringify([1000, 2000, 4000, 8000]), JSON.stringify(this.clock.waits));
    Assert.areEqual(6, launcher.calls.length);
    Assert.areEqual(12, this.published.length);
    Assert.isTrue(this.published.every((t, i) => t === (i % 2 === 0 ? "Connecting" : "Ready")));
  }

  @TestMethod
  public async stopsOnTheSixthEndInARowWithTheLastCauseAndStartsAfreshOnRetry(): Promise<void> {
    const launcher = new FakeRuntimeLauncher();
    const startup = this.create(launcher);

    await startup.startAsync();
    for (let end = 0; end < 5; end++)
      await this.endSoonAsync(launcher, null);
    await this.endSoonAsync(launcher, RuntimeStartupTests.INVALID);
    const stopped = startup.current.toJson();
    this.clock.advance(60000);
    await setImmediate();
    const callsWhileStopped = launcher.calls.length;
    Assert.isTrue(await startup.actAsync("retry"));
    await this.endSoonAsync(launcher, null);

    const details = "The connection to the runtime ended 6 times in a row, each within 30 seconds of connecting, so the main process stopped connecting again. The last time, the main process ended it (InvalidMessage): A frame is not a valid message.";
    Assert.areEqual(JSON.stringify({ kind: "Failed", details: [details] }), JSON.stringify(stopped));
    Assert.areEqual(6, callsWhileStopped);
    const ended = "The runtime ended its connection to the main process, so the main process connects again.";
    Assert.areEqual(
      JSON.stringify([...Array<string>(5).fill(ended), `The runtime could not be started or reached, so the window offers to try again: ${details}`, ended]),
      JSON.stringify(this.logged));
    Assert.areEqual(JSON.stringify([1000, 2000, 4000, 8000]), JSON.stringify(this.clock.waits));
    Assert.areEqual("Ready", startup.current.kind);
    Assert.areEqual(8, launcher.calls.length);
  }

  @TestMethod
  public async saysTheRuntimeEndedTheLastConnectionWhenItStops(): Promise<void> {
    const launcher = new FakeRuntimeLauncher();
    const startup = this.create(launcher);

    await startup.startAsync();
    for (let end = 0; end < 6; end++)
      await this.endSoonAsync(launcher, null);

    Assert.areEqual("Failed", startup.current.kind);
    Assert.isTrue(startup.current.details[0]?.endsWith("so the main process stopped connecting again. The last time, the runtime ended it.") === true);
    Assert.areEqual(6, launcher.calls.length);
  }

  @TestMethod
  public async reconnectsAtOnceAgainAfterAConnectionStaysReadyFor30Seconds(): Promise<void> {
    const launcher = new FakeRuntimeLauncher();
    const startup = this.create(launcher);

    await startup.startAsync();
    await this.endSoonAsync(launcher, null);
    await this.endSoonAsync(launcher, null);
    this.clock.advance(29999);
    await this.endSoonAsync(launcher, null);
    this.clock.advance(30000);
    launcher.listener?.onDisconnected(null);
    await setImmediate();

    Assert.areEqual(JSON.stringify([1000, 2000]), JSON.stringify(this.clock.waits));
    Assert.areEqual("Ready", startup.current.kind);
    Assert.areEqual(5, launcher.calls.length);
  }

  @TestMethod
  public async closingDuringAReconnectionWaitEndsTheWait(): Promise<void> {
    const launcher = new FakeRuntimeLauncher();
    const startup = this.create(launcher);

    await startup.startAsync();
    await this.endSoonAsync(launcher, null);
    launcher.listener?.onDisconnected(null);
    await setImmediate();
    const pending = this.clock.pending;
    startup.close();
    this.clock.advance(1000);
    await setImmediate();

    Assert.areEqual(1, pending);
    Assert.areEqual(0, this.clock.pending);
    Assert.areEqual("Connecting", startup.current.kind);
    Assert.areEqual(2, launcher.calls.length);
  }

  @TestMethod
  public async offersToTryAgainWhenReconnectingFailsUnexpectedly(): Promise<void> {
    const launcher = new FakeRuntimeLauncher(new FakeRuntimeConnection(), new Error("ENOENT: no such file or directory, open 'runtime.json'"));
    const startup = this.create(launcher);

    await startup.startAsync();
    launcher.listener?.onDisconnected(null);
    await setImmediate();
    const failed = startup.current.toJson();
    Assert.isTrue(await startup.actAsync("retry"));

    Assert.areEqual(JSON.stringify({ kind: "Failed", details: ["Error: ENOENT: no such file or directory, open 'runtime.json'"] }), JSON.stringify(failed));
    Assert.areEqual(2, this.logged.length);
    Assert.areEqual("The runtime ended its connection to the main process, so the main process connects again.", this.logged[0]);
    Assert.areEqual(JSON.stringify(["Connecting", "Ready", "Connecting", "Failed", "Connecting", "Ready"]), JSON.stringify(this.published));
    Assert.areEqual(3, launcher.calls.length);
  }

  @TestMethod
  public async ignoresTheEndOfARefusedConnection(): Promise<void> {
    const launcher = new FakeRuntimeLauncher(new PreShellDataFoundException(new PreShellData("/data/old")));
    const startup = this.create(launcher);

    await startup.startAsync();
    launcher.listener?.onDisconnected(null);
    await setImmediate();

    Assert.areEqual(1, launcher.calls.length);
    Assert.areEqual("PreShellData", startup.current.kind);
  }

  @TestMethod
  public async keepsItsConnectionOpenUntilTheRuntimeEndedThenClosesItAndItsEndStartsNoAttach(): Promise<void> {
    const launcher = new FakeRuntimeLauncher();
    const startup = this.create(launcher);
    await startup.startAsync();
    let isClosedBefore: boolean | undefined;
    launcher.onEndUnstopped = () => {
      isClosedBefore = launcher.connections[0]?.isClosed;
      launcher.listener?.onDisconnected(null);
      return Promise.resolve(true);
    };

    const isEnded = await startup.endUnstoppedAsync();
    await setImmediate();

    Assert.isTrue(isEnded);
    Assert.isTrue(isClosedBefore === false);
    Assert.isTrue(launcher.connections[0]?.isClosed === true);
    Assert.areEqual(JSON.stringify(["attach main IfIdle", "endUnstopped"]), JSON.stringify(launcher.calls));
    Assert.areEqual("Ready", startup.current.kind);
  }

  @TestMethod
  @TestData("before", 2)
  @TestData("after", 2)
  @TestData("never", 1)
  public async connectsAgainOnlyOnceAQuitIsCancelledWhileItWaitsForTheRuntimeToEnd(ends: string, attached: number): Promise<void> {
    const launcher = new FakeRuntimeLauncher();
    const startup = this.create(launcher);
    await startup.startAsync();
    const cancelled = new AbortController();
    const signals: (AbortSignal | undefined)[] = [];
    launcher.onEndUnstopped = signal => {
      signals.push(signal);
      if (ends === "before")
        launcher.listener?.onDisconnected(null);
      return Promise.resolve(false);
    };

    const isEnded = await startup.endUnstoppedAsync(cancelled.signal);
    await setImmediate();
    const calls = launcher.calls.join(",");
    const isOpen = launcher.connections[0]?.isClosed === false;
    startup.resume();
    startup.resume();
    if (ends === "after")
      launcher.listener?.onDisconnected(null);
    await Condition.waitAsync(() => launcher.calls.filter(t => t.startsWith("attach")).length === attached && startup.current.kind === "Ready");

    Assert.isFalse(isEnded);
    Assert.isTrue(isOpen && signals[0] === cancelled.signal);
    Assert.areEqual("attach main IfIdle,endUnstopped", calls);
  }

  @TestMethod
  public async closesItsConnectionBeforeItEndsTheRuntimeAtOnce(): Promise<void> {
    const launcher = new FakeRuntimeLauncher();
    const startup = this.create(launcher);
    await startup.startAsync();
    let isClosedBefore: boolean | undefined;
    launcher.onEndNow = () => {
      isClosedBefore = launcher.connections[0]?.isClosed;
      return Promise.resolve(true);
    };

    const isEnded = await startup.endNowAsync();
    await setImmediate();

    Assert.isTrue(isEnded);
    Assert.isTrue(isClosedBefore === true);
    Assert.areEqual(JSON.stringify(["attach main IfIdle", "endNow"]), JSON.stringify(launcher.calls));
  }

  @TestMethod
  public async closesItsConnection(): Promise<void> {
    const launcher = new FakeRuntimeLauncher();
    const startup = this.create(launcher);

    await startup.startAsync();
    startup.close();
    launcher.listener?.onDisconnected(null);

    Assert.areEqual("true|", `${launcher.connections[0]?.isClosed}|${launcher.connections[0]?.calls.join(",")}`);
    Assert.areEqual(1, launcher.calls.length);
  }

  @TestMethod
  public async saysThatItLeavesItsConnectionOnlyOnceItCloses(): Promise<void> {
    const launcher = new FakeRuntimeLauncher();
    const startup = this.create(launcher);
    await startup.startAsync();

    const before = launcher.listener?.isLeaving?.();
    startup.close();

    Assert.areEqual("false|true", `${before}|${launcher.listener?.isLeaving?.()}`);
  }

  @TestMethod
  public async stopsAnIdleRuntimeWhoseConnectionArrivesAfterClosingAndClosesItOnceItAnswered(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const answered = Promise.withResolvers<Response>();
    connection.deferred.set(ShellMethods.stop.text, () => answered.promise);

    const late = await this.closeWhileConnectingAsync(connection);
    const before = connection.isClosed;
    answered.resolve(Response.success("r", null));
    await Condition.waitAsync(() => connection.isClosed);

    Assert.isFalse(before);
    Assert.areEqual(JSON.stringify([[ShellMethods.stop.text], [new StopRequest(StopPolicy.IfIdle, true, true).toJson()]]), JSON.stringify([connection.calls, connection.payloads]));
    Assert.areEqual("Connecting|0", `${late.current.kind}|${this.logged.length}`);
  }

  @TestMethod
  public async closesALateConnectionAlsoWhenItsRuntimeIsNotStoppedAndSaysWhyUnlessItWorks(): Promise<void> {
    const working = new FakeRuntimeConnection();
    working.answers.set(ShellMethods.stop.text, Response.failure("r", new Failure(FailureCode.Conflict, "Work is in progress.")));
    const refusing = new FakeRuntimeConnection();
    refusing.answers.set(ShellMethods.stop.text, Response.failure("r", RuntimeStartupTests.INVALID));
    const lost = new FakeRuntimeConnection();
    lost.rejection = new Error("the connection was lost");

    for (const connection of [working, refusing, lost]) {
      await this.closeWhileConnectingAsync(connection);
      await Condition.waitAsync(() => connection.isClosed);
    }

    Assert.areEqual(2, this.logged.length);
    Assert.isTrue(this.logged[0]?.endsWith(": A frame is not a valid message.") === true);
    Assert.isTrue(this.logged[1]?.endsWith(": Error: the connection was lost") === true);
  }

  @TestMethod
  public async freezesForAnUpdateSavesTheWindowsAndThawsWhenItEnds(): Promise<void> {
    const launcher = new FakeRuntimeLauncher();
    const startup = this.create(launcher);
    await startup.startAsync();
    this.updates.problems = ["Notes couldn't save"];

    launcher.listener?.onEvent(new Event(ShellEvents.updating, null));
    await setImmediate();
    const frozen = startup.current.toJson();
    launcher.listener?.onEvent(new Event(ShellEvents.updateEnded, null));
    launcher.listener?.onEvent(new Event(ShellEvents.updateEnded, null));

    const connection = launcher.connections[0];
    Assert.areEqual(JSON.stringify({ kind: "Updating", details: ["0.3.0"] }), JSON.stringify(frozen));
    Assert.areEqual(1, this.updates.saveCount);
    Assert.areEqual(JSON.stringify(["desktop.updateSaved"]), JSON.stringify(connection?.calls));
    Assert.areEqual(JSON.stringify(new UpdateSaved(4121, ["Notes couldn't save"]).toJson()), JSON.stringify(connection?.payloads[0]));
    Assert.areEqual(JSON.stringify(["Connecting", "Ready", "Updating", "Updating", "Ready"]), JSON.stringify(this.published));
    Assert.areEqual(JSON.stringify(["desktop.updating", "desktop.updateEnded", "desktop.updateEnded"]), JSON.stringify(this.events));
  }

  @TestMethod
  @TestData("")
  @TestData("The open tabs of a window couldn't be saved.")
  public async answersARetriedUpdateOnlyWithItsOwnSaveWhateverTheEarlierOneSays(late: string): Promise<void> {
    const launcher = new FakeRuntimeLauncher();
    const startup = this.create(launcher);
    await startup.startAsync();
    const [first, second] = [Promise.withResolvers<readonly string[]>(), Promise.withResolvers<readonly string[]>()];
    this.updates.saves.push(first.promise, second.promise);
    launcher.listener?.onEvent(new Event(ShellEvents.updating, new UpdateAnnouncement(1).toJson()));
    await setImmediate();
    launcher.listener?.onEvent(new Event(ShellEvents.updateEnded, null));
    launcher.listener?.onEvent(new Event(ShellEvents.updating, new UpdateAnnouncement(2).toJson()));
    await setImmediate();

    first.resolve(String.isNullOrEmpty(late) ? [] : [late]);
    await setImmediate();
    const connection = launcher.connections[0];
    const before = connection?.calls.length;
    second.resolve(["Notes couldn't save"]);
    await setImmediate();

    Assert.areEqual(2, this.updates.saveCount);
    Assert.areEqual(0, before);
    Assert.areEqual(JSON.stringify([new UpdateSaved(4121, ["Notes couldn't save"], 2).toJson()]), JSON.stringify(connection?.payloads));
    Assert.areEqual(JSON.stringify(["An update ended before the windows had saved for it, so their answer was left out."]), JSON.stringify(this.logged));
  }

  @TestMethod
  public async readsTheBarrierForARetriedUpdateWithoutSavingForTheEarlierOne(): Promise<void> {
    const launcher = new FakeRuntimeLauncher();
    const startup = this.create(launcher);
    await startup.startAsync();
    const reading = Promise.withResolvers<null>();
    this.updates.reading = reading.promise;

    launcher.listener?.onEvent(new Event(ShellEvents.updating, null));
    launcher.listener?.onEvent(new Event(ShellEvents.updateEnded, null));
    launcher.listener?.onEvent(new Event(ShellEvents.updating, null));
    reading.resolve(null);
    await setImmediate();

    Assert.areEqual(1, this.updates.saveCount);
    Assert.areEqual(JSON.stringify(["desktop.updateSaved"]), JSON.stringify(launcher.connections[0]?.calls));
  }

  @TestMethod
  public async namesNoVersionWhenTheBarrierCannotBeReadAndLogsASaveItCouldNotReport(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    connection.rejection = new ConnectionClosedException();
    const launcher = new FakeRuntimeLauncher(connection);
    const startup = this.create(launcher);
    await startup.startAsync();
    this.updates.barriers.push(new Error("The barrier is not JSON."));

    launcher.listener?.onEvent(new Event(ShellEvents.updating, null));
    await setImmediate();

    Assert.areEqual(JSON.stringify({ kind: "Updating", details: [String.empty] }), JSON.stringify(startup.current.toJson()));
    Assert.areEqual(JSON.stringify(["The runtime was not told that the windows had saved for the update: ConnectionClosedException: The connection to the runtime is closed."]), JSON.stringify(this.logged));
  }

  @TestMethod
  public async ignoresAnUpdateAnnouncedOnceItHasClosed(): Promise<void> {
    const launcher = new FakeRuntimeLauncher();
    const startup = this.create(launcher);
    await startup.startAsync();
    startup.close();

    launcher.listener?.onEvent(new Event(ShellEvents.updating, null));
    await setImmediate();

    Assert.areEqual(0, this.updates.saveCount);
    Assert.areEqual("Ready", startup.current.kind);
  }

  @TestMethod
  public async keepsWaitingWhileItsRuntimeIsGoneUntilTheUpdateCanBeSeenToHaveEnded(): Promise<void> {
    const launcher = new FakeRuntimeLauncher();
    const startup = this.create(launcher);
    await startup.startAsync();
    launcher.listener?.onEvent(new Event(ShellEvents.updating, null));
    await setImmediate();
    this.updates.ended.push(new Error("ps exited with code 1."), false, true);
    const published = this.published.length;

    launcher.listener?.onDisconnected(null);
    const republished = this.published.slice(published);
    for (let check = 0; check < 3; check++) {
      await setImmediate();
      this.clock.advance(1000);
      await setImmediate();
    }
    await setImmediate();

    Assert.areEqual(0, this.updates.quitCount);
    Assert.areEqual(JSON.stringify(["attach main IfIdle", "attach main IfIdle"]), JSON.stringify(launcher.calls));
    Assert.areEqual(JSON.stringify([1000, 1000]), JSON.stringify(this.clock.waits));
    Assert.areEqual("Ready", startup.current.kind);
    Assert.areEqual(JSON.stringify(["Updating"]), JSON.stringify(republished));
  }

  @TestMethod
  public async goesBackToWhereItWasWhenTheUpdateEndsBeforeItKnowsTheVersion(): Promise<void> {
    const launcher = new FakeRuntimeLauncher();
    const startup = this.create(launcher);
    await startup.startAsync();
    let read: (barrier: null) => void = () => undefined;
    this.updates.reading = new Promise(resolve => {
      read = resolve;
    });

    launcher.listener?.onEvent(new Event(ShellEvents.updating, null));
    const frozen = startup.current.toJson();
    launcher.listener?.onEvent(new Event(ShellEvents.updateEnded, null));
    read(null);
    await setImmediate();

    Assert.areEqual(JSON.stringify({ kind: "Updating", details: [String.empty] }), JSON.stringify(frozen));
    Assert.areEqual(0, this.updates.saveCount);
    Assert.areEqual(JSON.stringify(["Connecting", "Ready", "Updating", "Ready"]), JSON.stringify(this.published));
  }

  @TestMethod
  public async reconnectsOnceTheBarrierIsGoneAndStopsWaitingWhenClosed(): Promise<void> {
    const launcher = new FakeRuntimeLauncher();
    const startup = this.create(launcher);
    await startup.startAsync();
    launcher.listener?.onEvent(new Event(ShellEvents.updating, null));
    await setImmediate();
    this.updates.ended.push(true);

    launcher.listener?.onDisconnected(null);
    await setImmediate();
    this.clock.advance(1000);
    for (let turn = 0; turn < 4; turn++)
      await setImmediate();
    const reconnected = startup.current.kind;
    launcher.listener?.onEvent(new Event(ShellEvents.updating, null));
    await setImmediate();
    launcher.listener?.onDisconnected(null);
    await setImmediate();
    startup.close();
    await setImmediate();

    Assert.areEqual("Ready", reconnected);
    Assert.areEqual(JSON.stringify(["attach main IfIdle", "attach main IfIdle"]), JSON.stringify(launcher.calls));
    Assert.areEqual(0, this.updates.quitCount);
    Assert.areEqual(0, this.clock.pending);
  }

  @TestMethod
  public async checksAgainAtOnceWhenTheBarrierChangesWhileItsRuntimeIsGone(): Promise<void> {
    const launcher = new FakeRuntimeLauncher();
    const startup = this.create(launcher);
    await startup.startAsync();
    launcher.listener?.onEvent(new Event(ShellEvents.updating, null));
    await setImmediate();
    this.updates.ended.push(false, true);

    launcher.listener?.onDisconnected(null);
    await setImmediate();
    const waiting = this.clock.pending;
    startup.barrierChanged();
    for (let turn = 0; turn < 3; turn++)
      await setImmediate();

    Assert.areEqual(1, waiting);
    Assert.areEqual(JSON.stringify(["attach main IfIdle", "attach main IfIdle"]), JSON.stringify(launcher.calls));
    Assert.areEqual(JSON.stringify([1000]), JSON.stringify(this.clock.waits));
    Assert.areEqual(0, this.clock.pending);
    Assert.areEqual("Ready", startup.current.kind);
  }

  @TestMethod
  public async keepsABarrierChangeThatArrivesWhileItChecks(): Promise<void> {
    const launcher = new FakeRuntimeLauncher();
    const startup = this.create(launcher);
    await startup.startAsync();
    launcher.listener?.onEvent(new Event(ShellEvents.updating, null));
    await setImmediate();
    this.updates.ended.push(false, true);

    launcher.listener?.onDisconnected(null);
    startup.barrierChanged();
    for (let turn = 0; turn < 3; turn++)
      await setImmediate();

    Assert.areEqual(JSON.stringify(["attach main IfIdle", "attach main IfIdle"]), JSON.stringify(launcher.calls));
    Assert.areEqual(JSON.stringify([1000]), JSON.stringify(this.clock.waits));
    Assert.areEqual(0, this.clock.pending);
  }

  @TestMethod
  public async attachesNoMoreOnceClosedWhileItsRuntimeIsGone(): Promise<void> {
    const launcher = new FakeRuntimeLauncher();
    const startup = this.create(launcher);
    await startup.startAsync();
    launcher.listener?.onEvent(new Event(ShellEvents.updating, null));
    await setImmediate();

    launcher.listener?.onDisconnected(null);
    await setImmediate();
    startup.close();
    this.updates.ended.push(true);
    startup.barrierChanged();
    this.clock.advance(1000);
    for (let turn = 0; turn < 3; turn++)
      await setImmediate();

    Assert.areEqual(JSON.stringify(["attach main IfIdle"]), JSON.stringify(launcher.calls));
    Assert.areEqual(1, this.updates.ended.length);
    Assert.areEqual(0, this.clock.pending);
  }

  @TestMethod
  public async quitsWhenTheRuntimeStartFindsAnUpdateInstalling(): Promise<void> {
    const launcher = new FakeRuntimeLauncher(new UpdateInProgressException(UpdateBarrierStatus.Held));
    const startup = this.create(launcher);

    await startup.startAsync();

    Assert.areEqual(JSON.stringify(["Held"]), JSON.stringify(this.updates.passed));
    Assert.areEqual(1, this.updates.quitCount);
    Assert.areEqual(JSON.stringify(["attach main IfIdle"]), JSON.stringify(launcher.calls));
    Assert.areEqual(JSON.stringify(["Connecting"]), JSON.stringify(this.published));
  }

  @TestMethod
  public async startsAgainOnceThePersonSettlesAnUnfinishedUpdate(): Promise<void> {
    const busy = (): WorkInProgressException => new WorkInProgressException(new RunningWork(["A reply"]));
    const launcher = new FakeRuntimeLauncher(busy(), new UpdateInProgressException(UpdateBarrierStatus.Unfinished));
    const startup = this.create(launcher);
    this.updates.passes = true;

    await startup.startAsync();
    await startup.actAsync("wait");

    Assert.areEqual(JSON.stringify(["Unfinished"]), JSON.stringify(this.updates.passed));
    Assert.areEqual(0, this.updates.quitCount);
    Assert.areEqual(JSON.stringify(["attach main IfIdle", "attach main IfIdle", "attach main IfIdle"]), JSON.stringify(launcher.calls));
    Assert.areEqual("Ready", startup.current.kind);
  }

  private async endSoonAsync(launcher: FakeRuntimeLauncher, failure: Failure | null): Promise<void> {
    launcher.listener?.onDisconnected(failure);
    await setImmediate();
    if (this.clock.pending > 0)
      this.clock.advance(this.clock.waits.at(-1) ?? 0);
    await setImmediate();
  }

  private async closeWhileConnectingAsync(connection: FakeRuntimeConnection): Promise<RuntimeStartup> {
    const startup = this.create(new FakeRuntimeLauncher(connection));
    const arriving = startup.startAsync();
    startup.close();
    await arriving;
    return startup;
  }

  private create(
    launcher: IRuntimeLauncher,
    handsOver: boolean = false,
    wait: (milliseconds: number, signal: AbortSignal) => Promise<void> = (t, signal) => this.clock.waitAsync(t, signal)): RuntimeStartup {
    return new RuntimeStartup(
      launcher,
      (t: StartupState) => this.published.push(t.kind),
      t => {
        this.handedOver.push(t.identity.productVersion);
        return handsOver;
      },
      RuntimeStartupTests.WAIT_INTERVAL,
      t => this.events.push(t.name.text),
      t => this.logged.push(t),
      () => this.clock.now(),
      wait,
      this.updates,
      t => this.shown.push(t));
  }
}
