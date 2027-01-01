/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";
import { PassThrough } from "node:stream";
import { pathToFileURL } from "node:url";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { Event, Failure, FailureCode, Response } from "@noldova/desktop.protocol";

import { PseudoTerminalStopOutcome } from "../../../src/enums/pseudo-terminal-stop-outcome.js";
import { CallUnansweredException } from "../../../src/exceptions/call-unanswered.exception.js";
import { ConnectionClosedException } from "../../../src/exceptions/connection-closed.exception.js";
import { MethodFailureException } from "../../../src/exceptions/method-failure.exception.js";
import { PseudoTerminalHostChangedException } from "../../../src/exceptions/pseudo-terminal-host-changed.exception.js";
import { PseudoTerminalKeyTakenException } from "../../../src/exceptions/pseudo-terminal-key-taken.exception.js";
import { PseudoTerminalNotFoundException } from "../../../src/exceptions/pseudo-terminal-not-found.exception.js";
import { TerminalHostUnreachableException } from "../../../src/exceptions/terminal-host-unreachable.exception.js";
import { TerminalHostUnreachedException } from "../../../src/exceptions/terminal-host-unreached.exception.js";
import type { IPseudoTerminalExit } from "../../../src/interfaces/i-pseudo-terminal-exit.js";
import { ClientSettings } from "../../../src/models/client-settings.js";
import { Endpoint } from "../../../src/models/endpoint.js";
import { HeldTerminalAttachment } from "../../../src/models/held-terminal-attachment.js";
import { HeldTerminalMethods } from "../../../src/models/held-terminal-methods.js";
import { HeldTerminalName } from "../../../src/models/held-terminal-name.js";
import { HeldTerminalRecord } from "../../../src/models/held-terminal-record.js";
import { HeldTerminalStart } from "../../../src/models/held-terminal-start.js";
import { HeldTerminalStarted } from "../../../src/models/held-terminal-started.js";
import { OutputReplay } from "../../../src/models/output-replay.js";
import { RuntimeClient } from "../../../src/services/client/runtime-client.js";
import { HeldTerminalLink } from "../../../src/services/terminal-host/held-terminal-link.js";
import type { RemoteTerminalHandle } from "../../../src/services/terminal-host/remote-terminal-handle.js";
import { CapturingConnector } from "../../fixtures/capturing-connector.fixture.js";
import { HeldTerminalLinkFixture } from "../../fixtures/held-terminal-link.fixture.js";
import { MockedTimersFixture } from "../../fixtures/mocked-timers.fixture.js";
import { OutputCollectorFixture } from "../../fixtures/output-collector.fixture.js";
import { RawServerFixture } from "../../fixtures/raw-server.fixture.js";
import { RecordingProcessEnderFixture } from "../../fixtures/recording-process-ender.fixture.js";
import { RuntimeClientFixture } from "../../fixtures/runtime-client.fixture.js";
import { RuntimeServerFixture } from "../../fixtures/runtime-server.fixture.js";
import { ScriptedConnectorFixture } from "../../fixtures/scripted-connector.fixture.js";

@TestClass
export class HeldTerminalLinkTests {
  @TestMethod
  public async stopsTheIdleHostAfterForgettingAShellWithoutOutputOrExit(): Promise<void> {
    using timers = new MockedTimersFixture();
    await using fixture = await HeldTerminalLinkFixture.createAsync();
    const library = await HeldTerminalLinkFixture.writeLibraryAsync(fixture.folder, String.empty, "silent", 0);
    const link = new HeldTerminalLink(fixture.connector, new PassThrough());
    const name = new HeldTerminalName("notes", "shell-1");
    const request = new HeldTerminalStart(name, library, "/bin/sh", [], null, 80, 24, fixture.folder, {}, false);
    const starting = link.startAsync(request).catch((error: unknown) => error);
    while ((await link.listAsync("notes")).length === 0)
      await new Promise<void>(resolve => setImmediate(resolve));

    await link.forgetAsync(name);
    const left = await link.listAsync("notes");
    const result = await Promise.race([starting, Promise.resolve(null)]);
    await link.closeAsync();
    Assert.isTrue(result instanceof PseudoTerminalNotFoundException);
    await timers.tickUntilAsync(fixture.host.waitForStopAsync(), 60_000);

    Assert.areEqual(0, left.length);
    Assert.isNull(await fixture.readProcessIdAsync());
  }

  @TestMethod
  public async attachesAgainAfterTheRuntimeLetGoWithTheKeptOutputAndNothingRepeated(): Promise<void> {
    await using fixture = await HeldTerminalLinkFixture.createAsync();
    const first = new HeldTerminalLink(fixture.connector, new PassThrough());
    const name = new HeldTerminalName("notes", "shell-1");

    const started = await first.startAsync(fixture.createStart(name));
    const firstOutput = new OutputCollectorFixture(t => started.onData(t));
    started.write("before");
    await firstOutput.waitForAsync("before");
    await first.closeAsync();
    await started.detached;
    const second = new HeldTerminalLink(fixture.connector, new PassThrough());
    const { handle, attachment } = await second.attachAsync(name);
    const secondOutput = new OutputCollectorFixture(t => handle.onData(t));
    handle.write("after");
    await secondOutput.waitForAsync("after");
    const records = await second.listAsync("notes");
    await second.forgetAsync(name);
    const exit = await HeldTerminalLinkTests.waitForExitAsync(handle);
    await second.closeAsync();

    Assert.areEqual(7, started.pid);
    Assert.areEqual("before", firstOutput.text);
    Assert.areEqual("before", attachment.replay.text);
    Assert.isFalse(attachment.replay.isTruncated);
    Assert.areEqual(7, handle.pid);
    Assert.areEqual("after", secondOutput.text);
    Assert.areEqual(1, records.length);
    Assert.areEqual("shell-1", records[0]?.key);
    Assert.areEqual(0, exit.exitCode);
  }

  @TestMethod
  public async detachesTheEarlierHandleWhenAnotherAttachTakesTheTerminalOver(): Promise<void> {
    await using fixture = await HeldTerminalLinkFixture.createAsync();
    const link = new HeldTerminalLink(fixture.connector, new PassThrough());
    const name = new HeldTerminalName("notes", "shell-1");

    const started = await link.startAsync(fixture.createStart(name));
    const { handle } = await link.attachAsync(name);
    await started.detached;
    const isStartedOpen = started.isOpen;
    await link.forgetAsync(name);
    await HeldTerminalLinkTests.waitForExitAsync(handle);
    await link.closeAsync();

    Assert.isFalse(isStartedOpen);
    Assert.isFalse(handle.isOpen);
  }

  @TestMethod
  public async letsGoOfItsHandleWhenAnotherRuntimeTakesTheTerminalOver(): Promise<void> {
    await using fixture = await HeldTerminalLinkFixture.createAsync();
    const earlier = new HeldTerminalLink(fixture.connector, new PassThrough());
    const later = new HeldTerminalLink(fixture.connector, new PassThrough());
    const name = new HeldTerminalName("notes", "shell-1");

    const started = await earlier.startAsync(fixture.createStart(name));
    const { handle } = await later.attachAsync(name);
    await started.detached;
    const isStartedOpen = started.isOpen;
    const isTakenOpen = handle.isOpen;
    const { handle: again } = await earlier.attachAsync(name);
    await handle.detached;
    await earlier.forgetAsync(name);
    await HeldTerminalLinkTests.waitForExitAsync(again);
    await earlier.closeAsync();
    await later.closeAsync();

    Assert.isFalse(isStartedOpen);
    Assert.isTrue(isTakenOpen);
    Assert.isFalse(handle.isOpen);
  }

  @TestMethod
  public async keepsTheEarlierAttachmentWithItsOutputWhenAnAttachThatNamesAnotherHostIsRefused(): Promise<void> {
    await using fixture = await HeldTerminalLinkFixture.createAsync();
    const link = new HeldTerminalLink(fixture.connector, new PassThrough());
    const name = new HeldTerminalName("notes", "shell-1");
    const started = await link.startAsync(fixture.createStart(name));
    const output = new OutputCollectorFixture(t => started.onData(t));

    const attaching = Assert.throwsAsync(() => link.attachAsync(name, "another-host"), PseudoTerminalHostChangedException);
    started.write("during ");
    const refused = await attaching;
    await Assert.throwsAsync(() => link.forgetAsync(name, "another-host"), PseudoTerminalHostChangedException);
    started.write("after");
    await output.waitForAsync("during after");
    const isOpen = started.isOpen;
    const { handle } = await link.attachAsync(name, started.hostId);
    await started.detached;
    await link.forgetAsync(name);
    await HeldTerminalLinkTests.waitForExitAsync(handle);
    await link.closeAsync();

    Assert.areEqual("shell-1", refused.key);
    Assert.isTrue(isOpen);
  }

  @TestMethod
  public async namesNoKeyGoneAndGivesNoEmptyListWhileAnotherHostMayHoldIt(): Promise<void> {
    const connector = new ScriptedConnectorFixture(() => Promise.reject(new Error("The terminal host was started.")), () => Promise.resolve(null));
    const diagnostics = new PassThrough({ encoding: "utf8" });
    const link = new HeldTerminalLink(connector, diagnostics);
    const name = new HeldTerminalName("notes", "shell-1");
    for (const look of [null, (): Promise<boolean> => Promise.resolve(true), (): Promise<boolean> => Promise.reject(new Error("no look"))]) {
      if (Object.isNull(look))
        delete connector.hasOtherHostsAsync;
      else
        connector.hasOtherHostsAsync = look;
      const failures = [await Assert.throwsAsync(() => link.attachAsync(name), TerminalHostUnreachableException),
        await Assert.throwsAsync(() => link.forgetAsync(name), TerminalHostUnreachableException)];
      await Assert.throwsAsync(() => link.listAsync("notes"), TerminalHostUnreachableException);

      Assert.isTrue(failures.every(t => t.cause instanceof PseudoTerminalNotFoundException && t.cause.key === "shell-1"));
      Assert.isTrue(await link.mayOthersRunAsync());
      Assert.isNull(await link.readHeldAsync("notes"));
      await Assert.throwsAsync(() => link.attachAsync(name, "a-host"), PseudoTerminalHostChangedException);
    }
    connector.hasOtherHostsAsync = () => Promise.resolve(false);

    await Assert.throwsAsync(() => link.attachAsync(name), PseudoTerminalNotFoundException);
    await Assert.throwsAsync(() => link.forgetAsync(name), PseudoTerminalNotFoundException);
    Assert.areEqual(0, (await link.listAsync("notes")).length);
    Assert.isFalse(await link.mayOthersRunAsync());
    Assert.isTrue(String(diagnostics.read()).includes("no look"));
  }

  @TestMethod
  public leavesAKeyFreeWhenItsTerminalIsTakenOverBeforeTheAttachIsAnswered(): Promise<void> {
    const name = new HeldTerminalName("notes", "shell-1");
    const attachment = new HeldTerminalAttachment(new HeldTerminalRecord(name.key, "/bin/sh", 7, new Date(0), 80, 24, null, false), new OutputReplay("", false), 0, "a-host");
    return RuntimeClientFixture.runRawAsync(
      (frame, index) => index === 0 ? [RuntimeClientFixture.AUTHENTICATED]
        : index < 3 ? [new Event(HeldTerminalMethods.detached, name.toJson()).toText(), Response.success(RawServerFixture.readId(frame), attachment.toJson()).toText()]
          : [Response.success(RawServerFixture.readId(frame), new HeldTerminalStarted(8, "a-host").toJson()).toText()],
      async (server, listener) => {
        let link: HeldTerminalLink | null = null;
        listener.onEvent = t => link?.onEvent(t);
        const client = await RuntimeClient.connectAsync(Endpoint.parse(server.endpoint.toString()), "token", RuntimeServerFixture.IDENTITY, "main", listener, new ClientSettings());
        link = new HeldTerminalLink(new ScriptedConnectorFixture(() => Promise.resolve(client), () => Promise.resolve(client)), new PassThrough());

        const first = await link.attachAsync(name);
        const second = await link.attachAsync(name);
        const areOpen = [first.handle.isOpen, second.handle.isOpen];
        const started = await link.startAsync(new HeldTerminalStart(name, "file:///pty/index.js", "/bin/sh", [], null, 80, 24, "/", {}, false));
        const isStartedOpen = started.isOpen;
        await link.closeAsync();

        Assert.areEqual("false,false", areOpen.join());
        Assert.isTrue(isStartedOpen);
        Assert.areEqual(8, started.pid);
      });
  }

  @TestMethod
  public async refusesATakenKeyAndNamesAKeyItDoesNotHold(): Promise<void> {
    await using fixture = await HeldTerminalLinkFixture.createAsync();
    const link = new HeldTerminalLink(fixture.connector, new PassThrough());
    const other = new HeldTerminalLink(fixture.connector, new PassThrough());
    const name = new HeldTerminalName("notes", "shell-1");
    const absent = new HeldTerminalName("notes", "shell-2");

    await link.startAsync(fixture.createStart(name));
    const takenHere = await Assert.throwsAsync(() => link.startAsync(fixture.createStart(name)), PseudoTerminalKeyTakenException);
    const takenThere = await Assert.throwsAsync(() => other.startAsync(fixture.createStart(name)), PseudoTerminalKeyTakenException);
    const unattached = await Assert.throwsAsync(() => link.attachAsync(absent), PseudoTerminalNotFoundException);
    const unforgotten = await Assert.throwsAsync(() => link.forgetAsync(absent), PseudoTerminalNotFoundException);
    const listed = await other.listAsync("notes");
    await link.forgetAsync(name);
    await link.closeAsync();
    await other.closeAsync();

    Assert.areEqual("shell-1", takenHere.key);
    Assert.areEqual("shell-1", takenThere.key);
    Assert.areEqual("shell-2", unattached.key);
    Assert.areEqual("shell-2", unforgotten.key);
    Assert.areEqual(1, listed.length);
  }

  @TestMethod
  public async reportsAFailedStartAndFreesItsKey(): Promise<void> {
    await using fixture = await HeldTerminalLinkFixture.createAsync();
    const link = new HeldTerminalLink(fixture.connector, new PassThrough());
    const name = new HeldTerminalName("notes", "shell-1");
    const missing = pathToFileURL(path.join(fixture.folder, "missing", "index.js")).href;

    await Assert.throwsAsync(() => link.startAsync(new HeldTerminalStart(name, missing, "/bin/sh", [], null, 80, 24, fixture.folder, {}, false)), MethodFailureException);
    const started = await link.startAsync(fixture.createStart(name));
    await link.forgetAsync(name);
    await HeldTerminalLinkTests.waitForExitAsync(started);
    await link.closeAsync();

    Assert.areEqual(7, started.pid);
  }

  @TestMethod
  public async endsItsHandlesWhenTheTerminalHostIsLost(): Promise<void> {
    await using fixture = await HeldTerminalLinkFixture.createAsync();
    const connector = new CapturingConnector(fixture.connector);
    const link = new HeldTerminalLink(connector, new PassThrough());
    const name = new HeldTerminalName("notes", "shell-1");

    const started = await link.startAsync(fixture.createStart(name));
    const exiting = HeldTerminalLinkTests.waitForExitAsync(started);
    connector.latest?.close();
    const exit = await exiting;
    const isOpen = started.isOpen;
    started.write("lost");
    await link.closeAsync();

    Assert.isUndefined(exit.exitCode);
    Assert.isFalse(isOpen);
  }

  @TestMethod
  public async endsEveryTerminalItHoldsAndStopsTheTerminalHost(): Promise<void> {
    await using fixture = await HeldTerminalLinkFixture.createAsync();
    const link = new HeldTerminalLink(fixture.connector, new PassThrough());

    const notes = await link.startAsync(fixture.createStart(new HeldTerminalName("notes", "shell-1")));
    const tasks = await link.startAsync(fixture.createStart(new HeldTerminalName("tasks", "shell-1")));
    const modules = await link.listModulesAsync();
    const exits = Promise.all([HeldTerminalLinkTests.waitForExitAsync(notes), HeldTerminalLinkTests.waitForExitAsync(tasks)]);
    await link.endAllAsync();
    await fixture.host.waitForStopAsync();
    await exits;
    const left = await link.listModulesAsync();
    await link.closeAsync();

    Assert.areEqual("notes,tasks", [...modules].sort().join(","));
    Assert.areEqual(0, left.length);
  }

  @TestMethod
  public async startsNoTerminalHostToListAttachForgetOrEndAndAnswersThatItHoldsNone(): Promise<void> {
    let starts = 0;
    let finds = 0;
    const link = new HeldTerminalLink(new ScriptedConnectorFixture(() => {
      starts++;
      return Promise.reject(new Error("The terminal host was started."));
    }, () => {
      finds++;
      return finds === 1 ? Promise.reject(new Error("The terminal host could not be read.")) : Promise.resolve(null);
    }), new PassThrough());
    const name = new HeldTerminalName("notes", "shell-1");

    const unread = await Assert.throwsAsync(() => link.listAsync("notes"), TerminalHostUnreachableException);
    const listed = await link.listAsync("notes");
    const modules = await link.listModulesAsync();
    const unattached = await Assert.throwsAsync(() => link.attachAsync(name), PseudoTerminalNotFoundException);
    const unforgotten = await Assert.throwsAsync(() => link.forgetAsync(name), PseudoTerminalNotFoundException);
    await link.endAllAsync();
    const startsBefore = starts;
    await Assert.throwsAsync(() => link.startAsync(new HeldTerminalStart(name, "file:///pty/index.js", "/bin/sh", [], null, 80, 24, "/", {}, false)), Error);
    await link.closeAsync();

    Assert.isTrue(String(unread.cause).includes("The terminal host could not be read."), String(unread.cause));
    Assert.areEqual(0, listed.length);
    Assert.areEqual(0, modules.length);
    Assert.areEqual("shell-1", unattached.key);
    Assert.areEqual("shell-1", unforgotten.key);
    Assert.areEqual(0, startsBefore);
    Assert.areEqual(1, starts);
  }

  @TestMethod
  public async tellsAHostThatCannotBeReachedFromNoneInEachCallAndStillStarts(): Promise<void> {
    await using fixture = await HeldTerminalLinkFixture.createAsync();
    const unreachable = Promise.withResolvers<null>();
    let starts = 0;
    const link = new HeldTerminalLink(new ScriptedConnectorFixture(t => {
      starts++;
      return fixture.connectAsync(t);
    }, () => unreachable.promise), new PassThrough());
    const name = new HeldTerminalName("notes", "shell-1");

    const refused = Promise.all([() => link.listAsync("notes"), () => link.attachAsync(name), () => link.forgetAsync(name), () => link.endAllAsync()]
      .map(t => Assert.throwsAsync(t, TerminalHostUnreachableException)));
    const starting = link.startAsync(fixture.createStart(new HeldTerminalName("notes", "shell-2")));
    unreachable.reject(new Error("no answer"));
    const failures = await refused;
    await starting;
    const listed = await link.listAsync("notes");
    await link.closeAsync();

    Assert.areEqual(4, failures.length);
    Assert.areEqual(1, starts);
    Assert.areEqual("shell-2", listed.map(t => t.key).join());
  }

  @TestMethod
  public async failsAListThatWaitsForAStartThatFailsWithItsOwnError(): Promise<void> {
    const connecting = Promise.withResolvers<never>();
    const link = new HeldTerminalLink(new ScriptedConnectorFixture(() => connecting.promise, () => Promise.resolve(null)), new PassThrough());

    const starting = Assert.throwsAsync(() => link.startAsync(new HeldTerminalStart(new HeldTerminalName("notes", "shell-1"), "file:///pty/index.js", "/bin/sh", [],
      null, 80, 24, "/", {}, false)), TerminalHostUnreachedException);
    const listing = Assert.throwsAsync(() => link.listAsync("notes"), TerminalHostUnreachableException);
    connecting.reject(new TerminalHostUnreachedException());
    const [, unread] = await Promise.all([starting, listing]);

    Assert.isTrue(unread.cause instanceof TerminalHostUnreachedException);
  }

  @TestMethod
  public async reportsAWriteTheTerminalHostRefusedAndEndsTheHandleOfATerminalAnAttachFindsGone(): Promise<void> {
    const ender = new RecordingProcessEnderFixture(30_000);
    await using fixture = await HeldTerminalLinkFixture.createAsync(ender);
    const diagnostics = new PassThrough({ encoding: "utf8" });
    const link = new HeldTerminalLink(fixture.connector, diagnostics);
    const other = new HeldTerminalLink(fixture.connector, new PassThrough());
    const name = new HeldTerminalName("notes", "shell-1");
    const stubborn = await HeldTerminalLinkFixture.writeLibraryAsync(fixture.folder, String.empty, "stubborn-pty");

    const started = await link.startAsync(new HeldTerminalStart(name, stubborn, "/bin/sh", [], null, 80, 24, fixture.folder, {}, false));
    const forgetting = other.forgetAsync(name);
    while (!(await link.listAsync("notes")).some(t => t.isEnding))
      await Promise.resolve();
    ender.release();
    await forgetting;
    const reported = HeldTerminalLinkTests.readOnceAsync(diagnostics);
    started.write("refused");
    const report = await reported;
    const unattached = await Assert.throwsAsync(() => link.attachAsync(name), PseudoTerminalNotFoundException);
    const isOpen = started.isOpen;
    await link.endAllAsync();
    await other.closeAsync();

    Assert.areEqual("shell-1", unattached.key);
    Assert.isFalse(isOpen);
    Assert.isTrue(report.startsWith("The terminal host did not take terminals.write: "), report);
  }

  @TestMethod
  public async endsTheEarlierHandleWhenTheTerminalHostDropsDuringAnAttachAndFreesItsKey(): Promise<void> {
    await using fixture = await HeldTerminalLinkFixture.createAsync();
    const connector = new CapturingConnector(fixture.connector);
    const link = new HeldTerminalLink(connector, new PassThrough());
    const other = new HeldTerminalLink(fixture.connector, new PassThrough());
    const name = new HeldTerminalName("notes", "shell-1");

    const started = await link.startAsync(fixture.createStart(name));
    const attaching = link.attachAsync(name);
    connector.latest?.close();
    const failed = await Assert.throwsAsync(() => attaching, Error);
    const isOpen = started.isOpen;
    await other.forgetAsync(name);
    const again = await link.startAsync(fixture.createStart(name));
    await link.forgetAsync(name);
    await link.closeAsync();
    await other.closeAsync();

    Assert.isNotNull(failed);
    Assert.isFalse(isOpen);
    Assert.isTrue(again.pid > 0);
  }

  @TestMethod
  public async rejectsAForgetStillWaitingWhenTheConnectionDropsOutsideAnEnd(): Promise<void> {
    await using fixture = await HeldTerminalLinkFixture.createAsync();
    const connector = new CapturingConnector(fixture.connector);
    const link = new HeldTerminalLink(connector, new PassThrough());
    const other = new HeldTerminalLink(fixture.connector, new PassThrough());
    const name = new HeldTerminalName("notes", "shell-1");

    await link.startAsync(fixture.createStart(name));
    const forgetting = link.forgetAsync(name);
    connector.latest?.close();
    const failed = await Assert.throwsAsync(() => forgetting, TerminalHostUnreachableException);
    await other.forgetAsync(name);
    await link.closeAsync();
    await other.closeAsync();

    Assert.isTrue(failed.cause instanceof ConnectionClosedException);
  }

  @TestMethod
  public async failsAListWithItsOwnErrorWhenTheConnectionDropsBeforeTheAnswer(): Promise<void> {
    await using fixture = await HeldTerminalLinkFixture.createAsync();
    const connector = new CapturingConnector(fixture.connector);
    const link = new HeldTerminalLink(connector, new PassThrough());

    await link.listAsync("notes");
    const listing = link.listAsync("notes");
    connector.latest?.close();
    const failed = await Assert.throwsAsync(() => listing, TerminalHostUnreachableException);
    const later = await link.listAsync("notes");
    await link.closeAsync();

    Assert.isTrue(failed.cause instanceof ConnectionClosedException);
    Assert.areEqual(0, later.length);
  }

  @TestMethod
  public async keepsTheErrorOfAStartWhenItsConnectionDrops(): Promise<void> {
    await using fixture = await HeldTerminalLinkFixture.createAsync();
    const connector = new CapturingConnector(fixture.connector);
    const link = new HeldTerminalLink(connector, new PassThrough());

    await link.listAsync("notes");
    const starting = link.startAsync(fixture.createStart(new HeldTerminalName("notes", "shell-1")));
    connector.latest?.close();
    const failed = await Assert.throwsAsync(() => starting, ConnectionClosedException);
    await link.closeAsync();

    Assert.isNotNull(failed);
  }

  @TestMethod
  public async answersAForgetStillWaitingAsGoneWhenTheConnectionDropsDuringAnEnd(): Promise<void> {
    const ender = new RecordingProcessEnderFixture(30_000);
    await using fixture = await HeldTerminalLinkFixture.createAsync(ender);
    const connector = new CapturingConnector(fixture.connector);
    const link = new HeldTerminalLink(connector, new PassThrough());
    const name = new HeldTerminalName("notes", "shell-1");
    const stubborn = await HeldTerminalLinkFixture.writeLibraryAsync(fixture.folder, String.empty, "stubborn-pty");

    await link.startAsync(new HeldTerminalStart(name, stubborn, "/bin/sh", [], null, 80, 24, fixture.folder, {}, false));
    const forgetting = Assert.throwsAsync(() => link.forgetAsync(name), PseudoTerminalNotFoundException);
    const ending = Assert.throwsAsync(() => link.endAllAsync(), ConnectionClosedException);
    await new Promise<void>(resolve => setImmediate(resolve));
    connector.latest?.close();
    const gone = await forgetting;
    const failed = await ending;
    ender.release();
    await link.closeAsync();

    Assert.areEqual("shell-1", gone.key);
    Assert.isNotNull(failed);
  }

  @TestMethod
  public tellsThatAProgramMayStillRunWhenTheTerminalHostGivesAnOutcomeItDoesNotKnow(): Promise<void> {
    return RuntimeClientFixture.runRawAsync(
      (frame, index) => index === 0 ? [RuntimeClientFixture.AUTHENTICATED] : [Response.success(RawServerFixture.readId(frame), "Unheard").toText()],
      async (server, listener) => {
        const client = await RuntimeClient.connectAsync(Endpoint.parse(server.endpoint.toString()), "token", RuntimeServerFixture.IDENTITY, "main", listener, new ClientSettings());
        const link = new HeldTerminalLink(new ScriptedConnectorFixture(() => Promise.resolve(client), () => Promise.resolve(client)), new PassThrough());

        const outcome = await link.forgetAsync(new HeldTerminalName("notes", "shell-1"));

        Assert.areEqual(PseudoTerminalStopOutcome.MayStillRun, outcome);
        await link.closeAsync();
      });
  }

  @TestMethod
  public failsAListWithItsOwnErrorWhenTheTerminalHostGivesNoAnswer(): Promise<void> {
    return RuntimeClientFixture.runRawAsync(
      (_frame, index) => index === 0 ? [RuntimeClientFixture.AUTHENTICATED] : [],
      async (server, listener) => {
        const settings = new ClientSettings(undefined, 1, 1);
        const client = await RuntimeClient.connectAsync(Endpoint.parse(server.endpoint.toString()), "token", RuntimeServerFixture.IDENTITY, "main", listener, settings);
        const link = new HeldTerminalLink(new ScriptedConnectorFixture(() => Promise.resolve(client), () => Promise.resolve(client)), new PassThrough());

        const failed = await Assert.throwsAsync(() => link.listAsync("notes"), TerminalHostUnreachableException);
        await link.closeAsync();

        Assert.isTrue(failed.cause instanceof CallUnansweredException);
      });
  }

  @TestMethod
  public async endsAnAttachedHandleAtOnceWhenItsProgramHasAlreadyExited(): Promise<void> {
    await using fixture = await HeldTerminalLinkFixture.createAsync();
    const first = new HeldTerminalLink(fixture.connector, new PassThrough());
    const second = new HeldTerminalLink(fixture.connector, new PassThrough());
    const name = new HeldTerminalName("notes", "shell-1");

    const started = await first.startAsync(fixture.createStart(name));
    started.write("exit");
    await HeldTerminalLinkTests.waitForExitAsync(started);
    const { handle } = await second.attachAsync(name);
    const exit = await HeldTerminalLinkTests.waitForExitAsync(handle);
    await second.forgetAsync(name);
    await first.closeAsync();
    await second.closeAsync();

    Assert.areEqual(3, exit.exitCode);
  }

  @TestMethod
  public async letsGoOfAStartingTerminalHostWhenClosedAndReportsALostConnection(): Promise<void> {
    const connecting = Promise.withResolvers<RuntimeClient>();
    const diagnostics = new PassThrough({ encoding: "utf8" });
    const link = new HeldTerminalLink(new ScriptedConnectorFixture(() => connecting.promise, () => Promise.resolve(null)), diagnostics);
    const name = new HeldTerminalName("notes", "shell-1");

    const starting = link.startAsync(new HeldTerminalStart(name, "file:///pty/index.js", "/bin/sh", [], null, 80, 24, "/", {}, false));
    const closing = link.closeAsync();
    connecting.reject(new Error("The terminal host did not start."));
    await closing;
    await Assert.throwsAsync(() => starting, Error);
    link.onDisconnected(new Failure(FailureCode.Disconnected, "The terminal host stopped."));

    Assert.areEqual("The connection to the terminal host ended: The terminal host stopped.\n", String(diagnostics.read()));
  }

  @TestMethod
  public async startsATerminalHostWhenTheOneItLookedForIsNotRunning(): Promise<void> {
    const finding = Promise.withResolvers<RuntimeClient | null>();
    let starts = 0;
    const link = new HeldTerminalLink(new ScriptedConnectorFixture(() => {
      starts++;
      return Promise.reject(new Error("The terminal host was started."));
    }, () => finding.promise), new PassThrough());

    const listing = link.listAsync("notes");
    const starting = link.startAsync(new HeldTerminalStart(new HeldTerminalName("notes", "shell-1"), "file:///pty/index.js", "/bin/sh", [], null, 80, 24, "/", {}, false));
    finding.resolve(null);
    const listed = await listing;
    const failure = await Assert.throwsAsync(() => starting, Error);
    await link.closeAsync();

    Assert.areEqual(0, listed.length);
    Assert.areEqual("The terminal host was started.", failure.message);
    Assert.areEqual(1, starts);
  }

  private static readOnceAsync(stream: PassThrough): Promise<string> {
    return new Promise(resolve => stream.once("data", (chunk: string) => resolve(chunk)));
  }

  private static waitForExitAsync(handle: RemoteTerminalHandle): Promise<IPseudoTerminalExit> {
    return new Promise<IPseudoTerminalExit>(resolve => handle.onExit(resolve));
  }

}
