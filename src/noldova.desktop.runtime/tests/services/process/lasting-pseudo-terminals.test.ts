/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";
import { pathToFileURL } from "node:url";
import * as pty from "node-pty";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { FailureCode } from "@noldova/desktop.protocol";
import {
  LastingPseudoTerminalOptions, MethodFailureException, PosixProcessApi, ProcessClock, ProcessStartFailedException, ProcessSupervisor, PseudoTerminalHostChangedException, PseudoTerminalKeyTakenException,
  PseudoTerminalNotFoundException, PseudoTerminalRequest, PseudoTerminalStopOutcome, TerminalHostUnreachableException, UpdatePreparingException, WindowsProcessApi
} from "@noldova/desktop.runtime";

import type { ITerminalHostConnector } from "../../../src/interfaces/i-terminal-host-connector.js";
import { DelayedConnectorFixture } from "../../fixtures/delayed-connector.fixture.js";
import { FailingConnectorFixture } from "../../fixtures/failing-connector.fixture.js";
import { HeldTerminalLinkFixture } from "../../fixtures/held-terminal-link.fixture.js";
import { OutputCollectorFixture } from "../../fixtures/output-collector.fixture.js";
import { ProcessSupervisorFixture } from "../../fixtures/process-supervisor.fixture.js";
import { RecordingProcessEnderFixture } from "../../fixtures/recording-process-ender.fixture.js";
import { ScriptedConnectorFixture } from "../../fixtures/scripted-connector.fixture.js";
import { SettingsFixture } from "../../fixtures/settings.fixture.js";

@TestClass
export class LastingPseudoTerminalsTests {
  @TestMethod
  public async quitsWhileAShellWaitsForItsFirstOutput(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using host = await HeldTerminalLinkFixture.createAsync();
    const processes = LastingPseudoTerminalsTests.create(settings, host);
    const library = await HeldTerminalLinkFixture.writeLibraryAsync(host.folder, HeldTerminalLinkFixture.ENDING_KILL, "silent", 0);
    const moduleId = ProcessSupervisorFixture.MODULE;
    const request = LastingPseudoTerminalsTests.request(host, "shell-1", library);
    const starting = Assert.throwsAsync(() => processes.startPseudoTerminalAsync(moduleId, request), ProcessStartFailedException);
    while ((await processes.listLastingPseudoTerminalsAsync(moduleId)).length === 0)
      await new Promise<void>(resolve => setImmediate(resolve));

    await processes.stopAllAsync(true);
    await starting;
    await host.host.waitForStopAsync();

    Assert.isNull(await host.readProcessIdAsync());
  }

  @TestMethod
  public async letsTheModuleForgetAShellWhoseStartStillWaitsForOutput(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using host = await HeldTerminalLinkFixture.createAsync();
    const processes = LastingPseudoTerminalsTests.create(settings, host);
    const library = await HeldTerminalLinkFixture.writeLibraryAsync(host.folder, String.empty, "silent", 0);
    const moduleId = ProcessSupervisorFixture.MODULE;
    const request = LastingPseudoTerminalsTests.request(host, "shell-1", library);
    const starting = Assert.throwsAsync(() => processes.startPseudoTerminalAsync(moduleId, request), ProcessStartFailedException);
    while ((await processes.listLastingPseudoTerminalsAsync(moduleId)).length === 0)
      await new Promise<void>(resolve => setImmediate(resolve));

    const stopping = processes.stopOwnedByAsync(moduleId);
    const listed = await processes.listLastingPseudoTerminalsAsync(moduleId);
    const stopped = await Promise.race([stopping, Promise.resolve(false)]);
    await processes.endLastingOfAsync(moduleId);
    await starting;
    await stopping;
    await processes.stopAllAsync(true);

    Assert.areEqual(1, listed.length);
    Assert.isTrue(Object.isUndefined(stopped));
    Assert.isNull(await host.readProcessIdAsync());
  }

  @TestMethod
  public async startsListsAttachesAndStopsALastingPseudoTerminal(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using host = await HeldTerminalLinkFixture.createAsync();
    const processes = LastingPseudoTerminalsTests.create(settings, host);

    const started = await processes.startPseudoTerminalAsync(ProcessSupervisorFixture.MODULE, LastingPseudoTerminalsTests.request(host, "shell-1"));
    const output = new OutputCollectorFixture(t => started.onOutput(t));
    started.write("kept");
    await output.waitForAsync("kept");
    const listed = await processes.listLastingPseudoTerminalsAsync(ProcessSupervisorFixture.MODULE);
    const attached = await processes.attachPseudoTerminalAsync(ProcessSupervisorFixture.MODULE, "shell-1");
    await started.detached;
    const isEnded = await attached.terminal.stopAsync();
    const exit = await attached.terminal.exited;
    const left = await processes.listLastingPseudoTerminalsAsync(ProcessSupervisorFixture.MODULE);
    await processes.stopAllAsync();

    Assert.areEqual("shell-1", started.lastingKey);
    Assert.areEqual(7, started.processId);
    Assert.areEqual(1, listed.length);
    Assert.areEqual("shell-1", listed[0]?.key);
    Assert.areEqual(80, listed[0]?.columns);
    Assert.isNull(listed[0]?.exit ?? null);
    Assert.areEqual("kept", attached.replay);
    Assert.isFalse(attached.isTruncated);
    Assert.areEqual("shell-1", attached.terminal.lastingKey);
    Assert.isTrue(isEnded);
    Assert.areEqual(0, exit.code);
    Assert.areEqual(0, left.length);
    Assert.areEqual(0, processes.programs.length);
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async listsATerminalWhileItIsEndedUntilItsEndIsKnown(ends: boolean): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    const ender = new RecordingProcessEnderFixture(ends ? 30_000 : 300);
    await using host = await HeldTerminalLinkFixture.createAsync(ender);
    const processes = LastingPseudoTerminalsTests.create(settings, host);
    const stubborn = await HeldTerminalLinkFixture.writeLibraryAsync(host.folder, String.empty, "stubborn-pty");
    const list = async (): Promise<string> => (await processes.listLastingPseudoTerminalsAsync(ProcessSupervisorFixture.MODULE)).map(t => `${t.key} ${t.isEnding}`).join();

    await processes.startPseudoTerminalAsync(ProcessSupervisorFixture.MODULE, LastingPseudoTerminalsTests.request(host, "shell-1", stubborn));
    const before = await list();
    const forgetting = Promise.allSettled([processes.forgetPseudoTerminalAsync(ProcessSupervisorFixture.MODULE, "shell-1")]);
    const during = await list();
    if (ends)
      ender.release();
    const [forgotten] = await forgetting;
    const after = await list();
    ender.release();
    await processes.stopAllAsync(true);

    Assert.areEqual("shell-1 false", before);
    Assert.areEqual("shell-1 true", during);
    Assert.areEqual(ends ? "fulfilled" : "rejected", forgotten.status);
    Assert.areEqual(ends ? String.empty : "shell-1 false", after);
  }

  @TestMethod
  public async tellsAModuleThatTheTerminalHostCannotBeReachedApartFromHoldingNothing(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    let isReachable = false;
    const processes = LastingPseudoTerminalsTests.create(settings, new ScriptedConnectorFixture(() => Promise.reject(new Error("no answer")),
      () => isReachable ? Promise.resolve(null) : Promise.reject(new Error("no answer"))));
    const moduleId = ProcessSupervisorFixture.MODULE;

    await Assert.throwsAsync(() => processes.listLastingPseudoTerminalsAsync(moduleId), TerminalHostUnreachableException);
    await Assert.throwsAsync(() => processes.attachPseudoTerminalAsync(moduleId, "shell-1"), TerminalHostUnreachableException);
    await Assert.throwsAsync(() => processes.forgetPseudoTerminalAsync(moduleId, "shell-1"), TerminalHostUnreachableException);
    isReachable = true;
    const listed = await processes.listLastingPseudoTerminalsAsync(moduleId);
    await Assert.throwsAsync(() => processes.forgetPseudoTerminalAsync(moduleId, "shell-1"), PseudoTerminalNotFoundException);
    await processes.stopAllAsync();

    Assert.areEqual(0, listed.length);
  }

  @TestMethod
  public async letsGoOfLastingPseudoTerminalsWhenItStopsAndLeavesThemRunning(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using host = await HeldTerminalLinkFixture.createAsync();
    const earlier = LastingPseudoTerminalsTests.create(settings, host);
    const later = LastingPseudoTerminalsTests.create(settings, host);

    const started = await earlier.startPseudoTerminalAsync(ProcessSupervisorFixture.MODULE, LastingPseudoTerminalsTests.request(host, "shell-1"));
    await earlier.stopAllAsync();
    await started.detached;
    const isExited = started.hasExited;
    const listed = await later.listLastingPseudoTerminalsAsync(ProcessSupervisorFixture.MODULE);
    await later.forgetPseudoTerminalAsync(ProcessSupervisorFixture.MODULE, "shell-1");
    const left = await later.listLastingPseudoTerminalsAsync(ProcessSupervisorFixture.MODULE);
    await later.stopAllAsync();

    Assert.isFalse(isExited);
    Assert.areEqual(1, listed.length);
    Assert.areEqual(0, left.length);
  }

  @TestMethod
  public async answersWhetherItEndedWhenStoppingATerminalAlreadyForgotten(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using host = await HeldTerminalLinkFixture.createAsync();
    const processes = LastingPseudoTerminalsTests.create(settings, host);

    const started = await processes.startPseudoTerminalAsync(ProcessSupervisorFixture.MODULE, LastingPseudoTerminalsTests.request(host, "shell-1"));
    await processes.forgetPseudoTerminalAsync(ProcessSupervisorFixture.MODULE, "shell-1");
    await started.exited;
    const isEnded = await started.stopAsync();
    await processes.stopAllAsync();

    Assert.isTrue(isEnded);
    Assert.areEqual(PseudoTerminalStopOutcome.MayStillRun, started.stopOutcome);
  }

  @TestMethod
  public async answersAStopAsBeforeAndTellsWhetherTheTerminalHostHadToForceIt(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    const ender = new RecordingProcessEnderFixture();
    await using host = await HeldTerminalLinkFixture.createAsync(ender);
    const processes = LastingPseudoTerminalsTests.create(settings, host);
    const first = await processes.startPseudoTerminalAsync(ProcessSupervisorFixture.MODULE, LastingPseudoTerminalsTests.request(host, "shell-1"));
    const second = await processes.startPseudoTerminalAsync(ProcessSupervisorFixture.MODULE, LastingPseudoTerminalsTests.request(host, "shell-2"));

    const isEnded = await first.stopAsync();
    ender.forced.push(7);
    const isForcedEnded = await second.stopAsync();
    await processes.stopAllAsync();

    Assert.areEqual("true true", `${isEnded} ${isForcedEnded}`);
    Assert.areEqual("Ended Forced", `${first.stopOutcome} ${second.stopOutcome}`);
  }

  @TestMethod
  public async listsAnEndedLastingPseudoTerminalWithItsExitUntilItIsForgotten(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using host = await HeldTerminalLinkFixture.createAsync();
    const processes = LastingPseudoTerminalsTests.create(settings, host);

    const started = await processes.startPseudoTerminalAsync(ProcessSupervisorFixture.MODULE, LastingPseudoTerminalsTests.request(host, "shell-1"));
    started.write("exit");
    await started.exited;
    const listed = await processes.listLastingPseudoTerminalsAsync(ProcessSupervisorFixture.MODULE);
    await processes.forgetPseudoTerminalAsync(ProcessSupervisorFixture.MODULE, "shell-1");
    await processes.stopAllAsync();

    Assert.areEqual(1, listed.length);
    Assert.areEqual(3, listed[0]?.exit?.code);
  }

  @TestMethod
  public async passesOnAStopTheTerminalHostFailed(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using host = await HeldTerminalLinkFixture.createAsync();
    const processes = LastingPseudoTerminalsTests.create(settings, host);
    const failing = await HeldTerminalLinkFixture.writeLibraryAsync(host.folder,
      "if (kills === 1) throw new Error(\"The program could not be ended.\"); ended({ exitCode: 0 });", "failing-pty");

    const started = await processes.startPseudoTerminalAsync(ProcessSupervisorFixture.MODULE, LastingPseudoTerminalsTests.request(host, "shell-1", failing));
    const failure = await Assert.throwsAsync(() => started.stopAsync(), MethodFailureException);
    await processes.forgetPseudoTerminalAsync(ProcessSupervisorFixture.MODULE, "shell-1");
    await processes.stopAllAsync();

    Assert.areEqual(FailureCode.Internal, failure.failure.code);
    Assert.areEqual(PseudoTerminalStopOutcome.MayStillRun, started.stopOutcome);
  }

  @TestMethod
  public async refusesATakenKeyAndReportsAStartTheTerminalHostRefused(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using host = await HeldTerminalLinkFixture.createAsync();
    const processes = LastingPseudoTerminalsTests.create(settings, host);
    const missing = pathToFileURL(path.join(host.folder, "missing", "index.js")).href;

    await processes.startPseudoTerminalAsync(ProcessSupervisorFixture.MODULE, LastingPseudoTerminalsTests.request(host, "shell-1"));
    const taken = await Assert.throwsAsync(() => processes.startPseudoTerminalAsync(ProcessSupervisorFixture.MODULE, LastingPseudoTerminalsTests.request(host, "shell-1")),
      PseudoTerminalKeyTakenException);
    const failed = await Assert.throwsAsync(() => processes.startPseudoTerminalAsync(ProcessSupervisorFixture.MODULE, new PseudoTerminalRequest(pty, process.execPath, [],
      host.folder, 80, 24, {}, { lasting: new LastingPseudoTerminalOptions("shell-2", missing) })), ProcessStartFailedException);
    const absent = await Assert.throwsAsync(() => processes.attachPseudoTerminalAsync(ProcessSupervisorFixture.MODULE, "shell-2"), PseudoTerminalNotFoundException);
    await processes.forgetPseudoTerminalAsync(ProcessSupervisorFixture.MODULE, "shell-1");
    await processes.stopAllAsync();

    Assert.areEqual("shell-1", taken.key);
    Assert.isNotNull(failed.cause ?? null);
    Assert.areEqual("shell-2", absent.key);
  }

  @TestMethod
  public async opensNoLastingTerminalOnceAnUpdateIsPreparedWhileItLooksTheProgramUp(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using host = await HeldTerminalLinkFixture.createAsync();
    const processes = LastingPseudoTerminalsTests.create(settings, host);

    const starting = processes.startPseudoTerminalAsync(ProcessSupervisorFixture.MODULE, LastingPseudoTerminalsTests.request(host, "shell-1"));
    processes.pause();
    await Assert.throwsAsync(() => starting, UpdatePreparingException);
    const listed = await processes.listLastingPseudoTerminalsAsync(ProcessSupervisorFixture.MODULE);
    await processes.stopAllAsync();

    Assert.areEqual(0, listed.length);
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async startsALastingTerminalWhoseSignalAbortsBeforeOrDuringTheLookupOfItsProgram(isBefore: boolean): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using host = await HeldTerminalLinkFixture.createAsync();
    const processes = LastingPseudoTerminalsTests.create(settings, host);
    const controller = new AbortController();
    const request = LastingPseudoTerminalsTests.request(host, "shell-1", host.libraryUrl, controller.signal);

    if (isBefore)
      controller.abort();
    const starting = processes.startPseudoTerminalAsync(ProcessSupervisorFixture.MODULE, request);
    controller.abort();
    const started = await starting;
    const listed = await processes.listLastingPseudoTerminalsAsync(ProcessSupervisorFixture.MODULE);
    const hasExited = started.hasExited;
    await processes.forgetPseudoTerminalAsync(ProcessSupervisorFixture.MODULE, "shell-1");
    await processes.stopAllAsync();

    Assert.areEqual("shell-1", started.lastingKey);
    Assert.areEqual("shell-1", listed.map(t => t.key).join());
    Assert.isFalse(hasExited);
  }

  @TestMethod
  public async sendsNoStartOnceAnUpdateIsPreparedWhileItConnectsToTheTerminalHost(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using host = await HeldTerminalLinkFixture.createAsync();
    const connector = new DelayedConnectorFixture(host);
    const processes = LastingPseudoTerminalsTests.create(settings, connector);

    const starting = processes.startPseudoTerminalAsync(ProcessSupervisorFixture.MODULE, LastingPseudoTerminalsTests.request(host, "shell-1"));
    await connector.asked;
    processes.pause();
    connector.release();
    await Assert.throwsAsync(() => starting, UpdatePreparingException);
    const whilePrepared = await processes.listLastingPseudoTerminalsAsync(ProcessSupervisorFixture.MODULE);
    processes.resume();
    const again = await processes.startPseudoTerminalAsync(ProcessSupervisorFixture.MODULE, LastingPseudoTerminalsTests.request(host, "shell-1"));
    await processes.forgetPseudoTerminalAsync(ProcessSupervisorFixture.MODULE, "shell-1");
    await processes.stopAllAsync();

    Assert.areEqual(0, whilePrepared.length);
    Assert.areEqual("shell-1", again.lastingKey);
  }

  @TestMethod
  public async refusesLastingPseudoTerminalsWithoutATerminalHost(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    const processes = ProcessSupervisorFixture.create(settings);
    const request = new PseudoTerminalRequest(pty, process.execPath, [], path.dirname(process.execPath), 80, 24, {},
      { lasting: new LastingPseudoTerminalOptions("shell-1", pathToFileURL(process.execPath).href) });

    await Assert.throwsAsync(() => processes.startPseudoTerminalAsync(ProcessSupervisorFixture.MODULE, request), ProcessStartFailedException);
    const listed = await processes.listLastingPseudoTerminalsAsync(ProcessSupervisorFixture.MODULE);
    const unattached = await Assert.throwsAsync(() => processes.attachPseudoTerminalAsync(ProcessSupervisorFixture.MODULE, "shell-1"), PseudoTerminalNotFoundException);
    const unforgotten = await Assert.throwsAsync(() => processes.forgetPseudoTerminalAsync(ProcessSupervisorFixture.MODULE, "shell-1"), PseudoTerminalNotFoundException);
    await processes.endLastingOfAsync(ProcessSupervisorFixture.MODULE);
    await processes.endLastingExceptAsync(new Set());
    await processes.stopAllAsync(true);

    Assert.areEqual(0, listed.length);
    Assert.areEqual("shell-1", unattached.key);
    Assert.areEqual("shell-1", unforgotten.key);
    Assert.areEqual(String.empty, settings.diagnostics.text);
  }

  @TestMethod
  public async endsTheLastingPseudoTerminalsOfAModuleAndOfModulesNotKept(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using host = await HeldTerminalLinkFixture.createAsync();
    const processes = LastingPseudoTerminalsTests.create(settings, host);

    await processes.startPseudoTerminalAsync("notes", LastingPseudoTerminalsTests.request(host, "shell-1"));
    await processes.startPseudoTerminalAsync("notes", LastingPseudoTerminalsTests.request(host, "shell-2"));
    await processes.startPseudoTerminalAsync("tasks", LastingPseudoTerminalsTests.request(host, "shell-1"));
    await processes.startPseudoTerminalAsync("mail", LastingPseudoTerminalsTests.request(host, "shell-1"));
    await processes.endLastingOfAsync("notes");
    const afterModule = await LastingPseudoTerminalsTests.countAsync(processes);
    await processes.endLastingExceptAsync(new Set(["tasks"]));
    const afterOthers = await LastingPseudoTerminalsTests.countAsync(processes);
    await processes.stopAllAsync();

    Assert.areEqual("notes 0, tasks 1, mail 1", afterModule);
    Assert.areEqual("notes 0, tasks 1, mail 0", afterOthers);
    Assert.areEqual(String.empty, settings.diagnostics.text);
  }

  @TestMethod
  public async goesOnEndingAModulesLastingPseudoTerminalsPastOneThatIsAlreadyGone(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using host = await HeldTerminalLinkFixture.createAsync();
    const processes = LastingPseudoTerminalsTests.create(settings, host);

    await processes.startPseudoTerminalAsync("notes", LastingPseudoTerminalsTests.request(host, "shell-1"));
    await processes.startPseudoTerminalAsync("notes", LastingPseudoTerminalsTests.request(host, "shell-2"));
    await Promise.all([processes.endLastingOfAsync("notes"), processes.endLastingOfAsync("notes")]);
    const left = await LastingPseudoTerminalsTests.countAsync(processes);
    await processes.stopAllAsync();

    Assert.areEqual("notes 0, tasks 0, mail 0", left);
    Assert.areEqual(String.empty, settings.diagnostics.text);
  }

  @TestMethod
  public async writesWhyItCouldNotEndAModulesLastingPseudoTerminalTheTerminalHostFailedToEnd(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using host = await HeldTerminalLinkFixture.createAsync();
    const processes = LastingPseudoTerminalsTests.create(settings, host);
    const failing = await HeldTerminalLinkFixture.writeLibraryAsync(host.folder,
      "if (kills === 1) throw new Error(\"The program could not be ended.\"); ended({ exitCode: 0 });", "failing-pty");

    await processes.startPseudoTerminalAsync("notes", LastingPseudoTerminalsTests.request(host, "shell-1", failing));
    await processes.endLastingOfAsync("notes");
    const left = await LastingPseudoTerminalsTests.countAsync(processes);
    await processes.endLastingOfAsync("notes");
    await processes.stopAllAsync();

    Assert.areEqual("notes 1, tasks 0, mail 0", left);
    Assert.areEqual(1, settings.diagnostics.text.split("The lasting pseudo-terminals could not be ended:").length - 1);
  }

  @TestMethod
  public async goesOnEndingLastingPseudoTerminalsPastOneThatCouldNotBeEnded(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using host = await HeldTerminalLinkFixture.createAsync();
    const processes = LastingPseudoTerminalsTests.create(settings, host);
    const failing = await HeldTerminalLinkFixture.writeLibraryAsync(host.folder,
      "if (kills === 1) throw new Error(\"The program could not be ended.\"); ended({ exitCode: 0 });", "failing-pty");

    await processes.startPseudoTerminalAsync("notes", LastingPseudoTerminalsTests.request(host, "shell-1", failing));
    await processes.startPseudoTerminalAsync("notes", LastingPseudoTerminalsTests.request(host, "shell-2"));
    await processes.startPseudoTerminalAsync("tasks", LastingPseudoTerminalsTests.request(host, "shell-1"));
    await processes.endLastingExceptAsync(new Set());
    const left = await processes.listLastingPseudoTerminalsAsync("notes");
    const counts = await LastingPseudoTerminalsTests.countAsync(processes);
    await processes.stopAllAsync();

    Assert.areEqual("shell-1", left.map(t => t.key).join(", "));
    Assert.areEqual("notes 1, tasks 0, mail 0", counts);
    Assert.areEqual(1, settings.diagnostics.text.split("The lasting pseudo-terminals could not be ended:").length - 1);
    Assert.isTrue(settings.diagnostics.text.includes("The pseudo-terminal shell-1 could not be ended"), settings.diagnostics.text);
  }

  @TestMethod
  public async endsEveryLastingPseudoTerminalAndTheTerminalHostWhenItStopsToEndThem(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using host = await HeldTerminalLinkFixture.createAsync();
    const processes = LastingPseudoTerminalsTests.create(settings, host);

    const started = await processes.startPseudoTerminalAsync(ProcessSupervisorFixture.MODULE, LastingPseudoTerminalsTests.request(host, "shell-1"));
    await processes.stopAllAsync(true);
    const exit = await started.exited;
    await host.host.waitForStopAsync();

    Assert.areEqual(0, exit.code);
  }

  @TestMethod
  public async endsAStopStillWaitingWhenItStopsToEndTheTerminalHostQuietly(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    const ender = new RecordingProcessEnderFixture(30_000);
    await using host = await HeldTerminalLinkFixture.createAsync(ender);
    const processes = LastingPseudoTerminalsTests.create(settings, host);
    const lingering = await HeldTerminalLinkFixture.writeLibraryAsync(host.folder, String.empty, "lingering-pty");

    const started = await processes.startPseudoTerminalAsync(ProcessSupervisorFixture.MODULE, LastingPseudoTerminalsTests.request(host, "shell-1", lingering));
    const stopping = started.stopAsync();
    ender.release();
    await processes.stopAllAsync(true);
    const isEnded = await stopping;
    await host.host.waitForStopAsync();

    Assert.isTrue(isEnded);
    Assert.areEqual(String.empty, settings.diagnostics.text);
  }

  @TestMethod
  public async writesWhyItCouldNotEndLastingPseudoTerminals(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    const unreadable = new Error("The terminal host could not be read.");
    const processes = new ProcessSupervisor(settings.database, process.platform, process.env, PosixProcessApi.create(process.platform), settings.diagnostics,
      WindowsProcessApi.create(), ProcessSupervisorFixture.LIMITS, ProcessClock.create(process.platform),
      new FailingConnectorFixture(unreadable));

    await processes.endLastingOfAsync("notes");
    await processes.endLastingExceptAsync(new Set());
    await processes.stopAllAsync(true);

    Assert.areEqual(3, settings.diagnostics.text.split("The lasting pseudo-terminals could not be ended: ").length - 1);
    Assert.areEqual(3, settings.diagnostics.text.split("[cause]: Error: The terminal host could not be read.").length - 1);
  }

  @TestMethod
  public async tellsWhichHostHoldsTheTerminalsOnlyWhileOneRuns(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using host = await HeldTerminalLinkFixture.createAsync();
    const processes = LastingPseudoTerminalsTests.create(settings, host);

    const running = await processes.readLastingPseudoTerminalHostAsync();
    await processes.stopAllAsync(true);
    await host.host.waitForStopAsync();
    const ended = await LastingPseudoTerminalsTests.create(settings, host).readLastingPseudoTerminalHostAsync();

    Assert.isNotNull(running);
    Assert.areEqual(1, running.runtimeRuns);
    Assert.isNull(ended);
  }

  @TestMethod
  public async neverShowsOrEndsAShellOfAnotherHostWithTheSameKey(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    await using first = await HeldTerminalLinkFixture.createAsync();
    await using second = await HeldTerminalLinkFixture.createAsync();
    let current = first;
    const connector = new ScriptedConnectorFixture(t => current.connectAsync(t), t => current.findAsync(t));
    const processes = LastingPseudoTerminalsTests.create(settings, connector);
    const other = LastingPseudoTerminalsTests.create(settings, second);
    const moduleId = ProcessSupervisorFixture.MODULE;
    const started = await processes.startPseudoTerminalAsync(moduleId, LastingPseudoTerminalsTests.request(first, "shell-1"));
    await other.startPseudoTerminalAsync(moduleId, LastingPseudoTerminalsTests.request(second, "shell-1"));
    const before = await processes.readLastingPseudoTerminalsAsync(moduleId);
    const attached = await processes.attachPseudoTerminalAsync(moduleId, "shell-1", before.host?.id);
    const listOther = async (): Promise<string> => (await other.listLastingPseudoTerminalsAsync(moduleId)).map(t => `${t.key} ${t.isEnding}`).join();

    current = second;
    first.host.requestStop();
    await first.host.waitForStopAsync();
    await attached.terminal.exited;
    const after = await processes.readLastingPseudoTerminalsAsync(moduleId);
    const attaching = await Assert.throwsAsync(() => processes.attachPseudoTerminalAsync(moduleId, "shell-1", before.host?.id), PseudoTerminalHostChangedException);
    const forgetting = await Assert.throwsAsync(() => processes.forgetPseudoTerminalAsync(moduleId, "shell-1", before.host?.id), PseudoTerminalHostChangedException);
    for (const terminal of [started, attached.terminal])
      await terminal.stopAsync().catch(() => undefined);
    const kept = await listOther();
    await processes.forgetPseudoTerminalAsync(moduleId, "shell-1", after.host?.id);
    const left = await listOther();
    await other.stopAllAsync(true);
    await second.host.waitForStopAsync();

    Assert.areEqual("shell-1", before.records.map(t => t.key).join());
    Assert.areEqual("shell-1", after.records.map(t => t.key).join());
    Assert.areNotEqual(before.host?.id, after.host?.id);
    Assert.areEqual("shell-1 shell-1", `${attaching.key} ${forgetting.key}`);
    Assert.areEqual("shell-1 false", kept);
    Assert.areEqual(String.empty, left);
    await Assert.throwsAsync(() => processes.forgetPseudoTerminalAsync(moduleId, "shell-1", after.host?.id), PseudoTerminalHostChangedException);
  }

  @TestMethod
  public async saysThatOthersMayRunUnlessItIsSureThatNoneDoes(): Promise<void> {
    await using settings = await SettingsFixture.createAsync();
    const find = (): Promise<null> => Promise.resolve(null);
    const start = (): Promise<never> => Promise.reject(new Error("no start"));
    const readAsync = async (hasOthersAsync?: () => Promise<boolean>): Promise<boolean> => {
      const connector: ITerminalHostConnector = new ScriptedConnectorFixture(start, find);
      if (Object.isUndefined(hasOthersAsync))
        delete connector.hasOtherHostsAsync;
      else
        connector.hasOtherHostsAsync = hasOthersAsync;
      const list = await LastingPseudoTerminalsTests.create(settings, connector).readLastingPseudoTerminalsAsync(ProcessSupervisorFixture.MODULE);
      Assert.isNull(list.host);
      Assert.areEqual(0, list.records.length);
      return list.mayOthersRun;
    };

    Assert.isTrue(await readAsync());
    Assert.isTrue(await readAsync(() => Promise.resolve(true)));
    Assert.isTrue(await readAsync(() => Promise.reject(new Error("no list"))));
    Assert.isFalse(await readAsync(() => Promise.resolve(false)));
  }

  private static async countAsync(processes: ProcessSupervisor): Promise<string> {
    const counts: string[] = [];
    for (const moduleId of ["notes", "tasks", "mail"])
      counts.push(`${moduleId} ${(await processes.listLastingPseudoTerminalsAsync(moduleId)).length}`);
    return counts.join(", ");
  }

  private static create(settings: SettingsFixture, connector: ITerminalHostConnector): ProcessSupervisor {
    return new ProcessSupervisor(settings.database, process.platform, process.env, PosixProcessApi.create(process.platform), settings.diagnostics, WindowsProcessApi.create(),
      ProcessSupervisorFixture.LIMITS, ProcessClock.create(process.platform), connector);
  }

  private static request(host: HeldTerminalLinkFixture, key: string, libraryUrl: string = host.libraryUrl, signal?: AbortSignal): PseudoTerminalRequest {
    return new PseudoTerminalRequest(pty, process.execPath, [], host.folder, 80, 24, {},
      { lasting: new LastingPseudoTerminalOptions(key, libraryUrl), ...Object.isUndefined(signal) ? {} : { signal } });
  }
}
