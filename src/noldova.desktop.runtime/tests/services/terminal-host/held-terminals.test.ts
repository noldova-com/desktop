/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonValue } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { type Event, FailureCode, type QualifiedName } from "@noldova/desktop.protocol";

import { MethodFailureException } from "../../../src/exceptions/method-failure.exception.js";
import type { ILibraryCopies } from "../../../src/interfaces/i-library-copies.js";
import type { IPseudoTerminalExit } from "../../../src/interfaces/i-pseudo-terminal-exit.js";
import type { IPseudoTerminalHandle } from "../../../src/interfaces/i-pseudo-terminal-handle.js";
import type { IPseudoTerminalOptions } from "../../../src/interfaces/i-pseudo-terminal-options.js";
import type { IPseudoTerminalSubscription } from "../../../src/interfaces/i-pseudo-terminal-subscription.js";
import { HeldTerminalAttachment } from "../../../src/models/held-terminal-attachment.js";
import { HeldTerminalMethods } from "../../../src/models/held-terminal-methods.js";
import { HeldTerminalName } from "../../../src/models/held-terminal-name.js";
import { HeldTerminalRecord } from "../../../src/models/held-terminal-record.js";
import { HeldTerminalSignal } from "../../../src/models/held-terminal-signal.js";
import { HeldTerminalSize } from "../../../src/models/held-terminal-size.js";
import { HeldTerminalStart } from "../../../src/models/held-terminal-start.js";
import { HeldTerminalText } from "../../../src/models/held-terminal-text.js";
import { LibraryCopy } from "../../../src/models/library-copy.js";
import { RequestContext } from "../../../src/models/request-context.js";
import { MethodRegistry } from "../../../src/services/registry/method-registry.js";
import { HeldTerminals } from "../../../src/services/terminal-host/held-terminals.js";
import { HeldTerminalEnderFixture } from "../../fixtures/held-terminal-ender.fixture.js";
import { MockedTimersFixture } from "../../fixtures/mocked-timers.fixture.js";
import { RecordingProcessEnderFixture } from "../../fixtures/recording-process-ender.fixture.js";

class SpawnCall {
  public readonly file: string;
  public readonly args: string[] | string;
  public readonly options: IPseudoTerminalOptions;

  public constructor(file: string, args: string[] | string, options: IPseudoTerminalOptions) {
    this.file = file;
    this.args = args;
    this.options = options;
  }
}

class FakeHandle implements IPseudoTerminalHandle {
  public pid: number;
  public readonly calls: string[] = [];
  public killsToEnd: number = 0;
  private readonly dataListeners: Set<(data: string) => void> = new Set();
  private readonly exitListeners: Set<(exit: IPseudoTerminalExit) => void> = new Set();

  public constructor(pid: number) {
    this.pid = pid;
  }

  public onData(listener: (data: string) => void): IPseudoTerminalSubscription {
    this.dataListeners.add(listener);
    return { dispose: () => this.dataListeners.delete(listener) };
  }

  public onExit(listener: (exit: IPseudoTerminalExit) => void): IPseudoTerminalSubscription {
    this.exitListeners.add(listener);
    return { dispose: () => this.exitListeners.delete(listener) };
  }

  public get dataListenerCount(): number {
    return this.dataListeners.size;
  }

  public emit(data: string): void {
    for (const listener of [...this.dataListeners])
      listener(data);
  }

  public end(exit: IPseudoTerminalExit): void {
    for (const listener of [...this.exitListeners])
      listener(exit);
  }

  public write(data: string): void {
    this.calls.push(`write ${JSON.stringify(data)}`);
  }

  public resize(columns: number, rows: number): void {
    this.calls.push(`resize ${columns}x${rows}`);
  }

  public pause(): void {
    this.calls.push("pause");
  }

  public resume(): void {
    this.calls.push("resume");
  }

  public kill(signal?: string): void {
    this.calls.push(`kill ${signal ?? "default"}`);
    if (this.calls.filter(t => t.startsWith("kill ")).length === this.killsToEnd)
      this.end({ exitCode: undefined, signal: 9 });
  }
}

class FakeCopies implements ILibraryCopies {
  public readonly calls: string[] = [];
  public readonly spawned: SpawnCall[] = [];
  public handle: FakeHandle = new FakeHandle(42);
  public isSpawnBroken: boolean = false;
  public isStalled: boolean = false;

  public acquireAsync(moduleId: string, libraryUrl: string): Promise<LibraryCopy> {
    this.calls.push(`acquire ${moduleId} ${libraryUrl}`);
    if (this.isStalled)
      return Promise.withResolvers<LibraryCopy>().promise;
    return Promise.resolve(new LibraryCopy(`/copies/${moduleId}`, {
      spawn: (file, args, options) => {
        if (this.isSpawnBroken)
          throw new Error("The library broke.");
        this.spawned.push(new SpawnCall(file, args, options));
        return this.handle;
      }
    }));
  }

  public releaseAsync(folder: string): Promise<void> {
    this.calls.push(`release ${folder}`);
    return Promise.resolve();
  }
}

@TestClass
export class HeldTerminalsTests {
  private static readonly NAME: HeldTerminalName = new HeldTerminalName("notes", "shell-1");

  @TestMethod
  public async startsAHeldTerminalFromTheModulesLibraryCopyAndRefusesItsKeyAgain(): Promise<void> {
    const copies = new FakeCopies();
    let changes = 0;
    const terminals = new HeldTerminals(copies, "linux", () => true, () => changes++, HeldTerminalEnderFixture.create());

    const processId = await terminals.startAsync(HeldTerminalsTests.start(["-l"]), 1);
    const taken = await Assert.throwsAsync(() => terminals.startAsync(HeldTerminalsTests.start(["-l"]), 1), MethodFailureException);
    copies.handle = new FakeHandle(43);
    await terminals.startAsync(HeldTerminalsTests.start([], "cmd /k", "shell-2"), 1);

    Assert.areEqual(42, processId);
    Assert.areEqual(FailureCode.Conflict, taken.failure.code);
    Assert.areEqual("A pseudo-terminal with the key shell-1 is already held.", taken.failure.message);
    Assert.areEqual(2, terminals.count);
    Assert.areEqual(2, changes);
    Assert.areEqual("acquire notes file:///modules/notes/node-pty/lib/index.js", copies.calls[0]);
    Assert.areEqual("/bin/bash", copies.spawned[0]?.file);
    Assert.areEqual(JSON.stringify(["-l"]), JSON.stringify(copies.spawned[0]?.args));
    Assert.areEqual("cmd /k", copies.spawned[1]?.args);
    Assert.areEqual(JSON.stringify({ name: "xterm-256color", cols: 80, rows: 24, cwd: "/home", env: { TERM: "xterm" }, useConptyDll: true, conptyInheritCursor: false }),
      JSON.stringify(copies.spawned[0]?.options));
    Assert.areEqual(JSON.stringify(["shell-1", "shell-2"]), JSON.stringify(terminals.list("notes").map(t => t.key)));
    Assert.areEqual(0, terminals.list("other").length);
  }

  @TestMethod
  public async namesTheModulesHoldingTerminalsAndEndsThemAll(): Promise<void> {
    const copies = new FakeCopies();
    let changes = 0;
    const terminals = new HeldTerminals(copies, "linux", () => true, () => changes++, HeldTerminalEnderFixture.create());
    const methods = new MethodRegistry();
    terminals.register(methods);
    const first = copies.handle;

    await terminals.startAsync(HeldTerminalsTests.start([]), 1);
    const modules = await HeldTerminalsTests.callAsync(methods, HeldTerminalMethods.modules, null, 1);
    const changesBefore = changes;
    await terminals.endAllAsync();
    const left = await HeldTerminalsTests.callAsync(methods, HeldTerminalMethods.modules, null, 1);

    Assert.areEqual("[\"notes\"]", JSON.stringify(modules));
    Assert.areEqual("kill default", first.calls.at(-1));
    Assert.areEqual("[]", JSON.stringify(left));
    Assert.areEqual(0, terminals.count);
    Assert.areEqual(changesBefore + 1, changes);
  }

  @TestMethod
  public async listsAShellRequestedBeforeTheListEvenWhileItsLibraryIsBeingCopied(): Promise<void> {
    const copies = new FakeCopies();
    copies.handle = new FakeHandle(0);
    const terminals = new HeldTerminals(copies, process.platform, () => false, () => undefined, HeldTerminalEnderFixture.create());
    const registry = new MethodRegistry();
    terminals.register(registry);

    const starting = terminals.startAsync(HeldTerminalsTests.start([]), 1);
    const listed = await HeldTerminalsTests.callAsync(registry, HeldTerminalMethods.list, { module: "notes" }, 1);
    copies.handle.end({ exitCode: 0 });
    await starting;

    Assert.isTrue(Array.isArray(listed) && listed.length === 1);
  }

  @TestMethod
  public async findsAShellToAttachToOrForgetWhileItsLibraryIsBeingCopied(): Promise<void> {
    const copies = new FakeCopies();
    const terminals = new HeldTerminals(copies, "linux", () => false, () => undefined, HeldTerminalEnderFixture.create());
    const registry = new MethodRegistry();
    terminals.register(registry);
    const name = HeldTerminalsTests.NAME.toJson();
    copies.handle.killsToEnd = 1;

    const first = terminals.startAsync(HeldTerminalsTests.start([]), 1);
    const attached = await HeldTerminalsTests.callAsync(registry, HeldTerminalMethods.attach, name, 2);
    await first;
    await HeldTerminalsTests.callAsync(registry, HeldTerminalMethods.forget, name, 1);
    copies.handle = new FakeHandle(0);
    const second = Assert.throwsAsync(() => terminals.startAsync(HeldTerminalsTests.start([]), 1), MethodFailureException);
    const outcome = await HeldTerminalsTests.callAsync(registry, HeldTerminalMethods.forget, name, 1);
    const refused = await second;

    Assert.isNotNull(attached);
    Assert.isNotNull(outcome);
    Assert.areEqual(FailureCode.NotFound, refused.failure.code);
    Assert.areEqual("kill default", copies.handle.calls.at(-1));
    Assert.areEqual(0, terminals.count);
  }

  @TestMethod
  public async refusesASecondStartOfAKeyWhileTheFirstIsStillStarting(): Promise<void> {
    const terminals = new HeldTerminals(new FakeCopies(), "linux", () => true, () => undefined, HeldTerminalEnderFixture.create());

    const first = terminals.startAsync(HeldTerminalsTests.start([]), 1);
    const counted = terminals.count;
    const second = await Assert.throwsAsync(() => terminals.startAsync(HeldTerminalsTests.start([]), 1), MethodFailureException);
    await first;

    Assert.areEqual(1, counted);
    Assert.areEqual(FailureCode.Conflict, second.failure.code);
    Assert.areEqual(1, terminals.count);
  }

  @TestMethod
  public async releasesTheCopyAndReportsAStartTheLibraryRefuses(): Promise<void> {
    const copies = new FakeCopies();
    copies.isSpawnBroken = true;
    const terminals = new HeldTerminals(copies, "linux", () => true, () => undefined, HeldTerminalEnderFixture.create());

    const refused = await Assert.throwsAsync(() => terminals.startAsync(HeldTerminalsTests.start([]), 1), MethodFailureException);

    Assert.areEqual(FailureCode.Unavailable, refused.failure.code);
    Assert.isTrue(refused.failure.message.startsWith("The held pseudo-terminal did not start: Error: The library broke."), refused.failure.message);
    Assert.areEqual("release /copies/notes", copies.calls[1]);
    Assert.areEqual(0, terminals.count);
  }

  @TestMethod
  public async answersAStartOnlyOnceTheProcessHasAnIdOrHasEnded(): Promise<void> {
    const copies = new FakeCopies();
    copies.handle = new FakeHandle(0);
    const terminals = new HeldTerminals(copies, "win32", () => true, () => undefined, HeldTerminalEnderFixture.create());

    const first = copies.handle;
    const starting = terminals.startAsync(HeldTerminalsTests.start([]), 1);
    await HeldTerminalsTests.untilWaitingAsync(first);
    first.emit("early");
    first.pid = 7;
    first.emit("ready");
    const processId = await starting;
    copies.handle = new FakeHandle(0);
    const ending = terminals.startAsync(HeldTerminalsTests.start([], null, "shell-2"), 1);
    await HeldTerminalsTests.untilWaitingAsync(copies.handle);
    copies.handle.end({ exitCode: 1 });
    const ended = await ending;

    Assert.areEqual(7, processId);
    Assert.areEqual(0, ended);
    Assert.areEqual(1, first.dataListenerCount);
    Assert.areEqual(1, copies.handle.dataListenerCount);
  }

  @TestMethod
  public async tellsTheConnectionThatHadATerminalWhenAnotherTakesItOver(): Promise<void> {
    const copies = new FakeCopies();
    const sent: string[] = [];
    const terminals = new HeldTerminals(copies, "linux", (t, u) => sent.push(`${u} ${t.name.text} ${JSON.stringify(t.payload)}`) > 0, () => undefined, HeldTerminalEnderFixture.create());
    await terminals.startAsync(HeldTerminalsTests.start([]), 1);

    terminals.attach(HeldTerminalsTests.NAME, 1);
    const kept = sent.length;
    terminals.attach(HeldTerminalsTests.NAME, 2);
    terminals.attach(HeldTerminalsTests.NAME, 2);
    copies.handle.emit("one\n");

    Assert.areEqual(0, kept);
    Assert.areEqual(`1 terminals.detached ${JSON.stringify({ module: "notes", key: "shell-1" })}`, sent[0]);
    Assert.areEqual(`2 terminals.output ${JSON.stringify({ module: "notes", key: "shell-1", data: "one\n", sequence: 1 })}`, sent[1]);
    Assert.areEqual(2, sent.length);
  }

  @TestMethod
  public async forwardsOutputToTheAttachedConnectionAndReplaysItOnAttach(): Promise<void> {
    const copies = new FakeCopies();
    const sent: string[] = [];
    let isReachable = true;
    const send = (event: Event, connection: number): boolean => {
      sent.push(`${connection} ${event.name.text} ${JSON.stringify(event.payload)}`);
      return isReachable;
    };
    const terminals = new HeldTerminals(copies, "linux", send, () => undefined, HeldTerminalEnderFixture.create());
    await terminals.startAsync(HeldTerminalsTests.start([]), 1);

    copies.handle.emit("one\n");
    const pausedName = HeldTerminalsTests.NAME;
    const registry = new MethodRegistry();
    terminals.register(registry);
    await HeldTerminalsTests.callAsync(registry, HeldTerminalMethods.pause, pausedName.toJson(), 1);
    isReachable = false;
    copies.handle.emit("two\n");
    copies.handle.emit("three\n");
    isReachable = true;
    const attachment = HeldTerminalAttachment.fromJson(await HeldTerminalsTests.callAsync(registry, HeldTerminalMethods.attach, pausedName.toJson(), 2));
    copies.handle.emit("four\n");

    Assert.areEqual(`1 terminals.output ${JSON.stringify({ module: "notes", key: "shell-1", data: "one\n", sequence: 1 })}`, sent[0]);
    Assert.areEqual(`1 terminals.output ${JSON.stringify({ module: "notes", key: "shell-1", data: "two\n", sequence: 2 })}`, sent[1]);
    Assert.areEqual(`2 terminals.output ${JSON.stringify({ module: "notes", key: "shell-1", data: "four\n", sequence: 4 })}`, sent[2]);
    Assert.areEqual(3, sent.length);
    Assert.areEqual("one\ntwo\nthree\n", attachment.replay.text);
    Assert.isFalse(attachment.replay.isTruncated);
    Assert.areEqual(3, attachment.sequence);
    Assert.areEqual(42, attachment.record.processId);
    Assert.areEqual("pause,resume", copies.handle.calls.join(","));
  }

  @TestMethod
  public async answersTheConsolesQueriesWhileDetachedOnWindowsOnly(): Promise<void> {
    const windows = new FakeCopies();
    const linux = new FakeCopies();
    const onWindows = new HeldTerminals(windows, "win32", () => false, () => undefined, HeldTerminalEnderFixture.create());
    const onLinux = new HeldTerminals(linux, "linux", () => false, () => undefined, HeldTerminalEnderFixture.create());
    await onWindows.startAsync(HeldTerminalsTests.start([]), 1);
    await onLinux.startAsync(HeldTerminalsTests.start([]), 1);

    windows.handle.emit("\u001b[6n");
    windows.handle.emit("\u001b[c");
    windows.handle.emit("\u001b[0c");
    windows.handle.emit("plain");
    linux.handle.emit("\u001b[6n\u001b[c");

    Assert.areEqual(["write \"\\u001b[1;1R\"", "write \"\\u001b[?1;2c\"", "write \"\\u001b[?1;2c\""].join(","), windows.handle.calls.join(","));
    Assert.areEqual(0, linux.handle.calls.length);
  }

  @TestMethod
  public async writesResizesSignalsAndDetachesThroughItsMethods(): Promise<void> {
    const copies = new FakeCopies();
    const terminals = new HeldTerminals(copies, "linux", () => true, () => undefined, HeldTerminalEnderFixture.create());
    const registry = new MethodRegistry();
    terminals.register(registry);
    const name = HeldTerminalsTests.NAME;
    await HeldTerminalsTests.callAsync(registry, HeldTerminalMethods.start, HeldTerminalsTests.start([]).toJson(), 1);

    await HeldTerminalsTests.callAsync(registry, HeldTerminalMethods.write, new HeldTerminalText(name, "ls\r").toJson(), 1);
    await HeldTerminalsTests.callAsync(registry, HeldTerminalMethods.resize, new HeldTerminalSize(name, 120, 40).toJson(), 1);
    await HeldTerminalsTests.callAsync(registry, HeldTerminalMethods.pause, name.toJson(), 1);
    await HeldTerminalsTests.callAsync(registry, HeldTerminalMethods.pause, name.toJson(), 1);
    await HeldTerminalsTests.callAsync(registry, HeldTerminalMethods.detach, name.toJson(), 2);
    await HeldTerminalsTests.callAsync(registry, HeldTerminalMethods.detach, name.toJson(), 1);
    await HeldTerminalsTests.callAsync(registry, HeldTerminalMethods.resume, name.toJson(), 1);
    await HeldTerminalsTests.callAsync(registry, HeldTerminalMethods.kill, new HeldTerminalSignal(name, "SIGTERM").toJson(), 1);
    await HeldTerminalsTests.callAsync(registry, HeldTerminalMethods.kill, new HeldTerminalSignal(name, null).toJson(), 1);
    const listed = await HeldTerminalsTests.callAsync(registry, HeldTerminalMethods.list, { module: "notes" }, 1);

    Assert.areEqual(["write \"ls\\r\"", "resize 120x40", "pause", "resume", "kill SIGTERM", "kill default"].join(","), copies.handle.calls.join(","));
    Assert.areEqual(120, HeldTerminalRecord.fromJson(Array.isArray(listed) ? listed[0] : null).columns);
  }

  @TestMethod
  public async keepsTheExitOfATerminalUntilItIsForgottenAndReleasesItsCopyAtTheExit(): Promise<void> {
    const copies = new FakeCopies();
    const sent: string[] = [];
    let changes = 0;
    const terminals = new HeldTerminals(copies, "linux", (t, u) => sent.push(`${u} ${t.name.text} ${JSON.stringify(t.payload)}`) > 0, () => changes++, HeldTerminalEnderFixture.create());
    const name = HeldTerminalsTests.NAME;
    await terminals.startAsync(HeldTerminalsTests.start([]), 1);
    const handle = copies.handle;

    handle.end({ exitCode: 0, signal: 15 });
    await Promise.resolve();
    const exited = terminals.list("notes")[0];
    const registry = new MethodRegistry();
    terminals.register(registry);
    await HeldTerminalsTests.callAsync(registry, HeldTerminalMethods.write, new HeldTerminalText(name, "late").toJson(), 1);
    await HeldTerminalsTests.callAsync(registry, HeldTerminalMethods.resize, new HeldTerminalSize(name, 10, 10).toJson(), 1);
    await HeldTerminalsTests.callAsync(registry, HeldTerminalMethods.pause, name.toJson(), 1);
    await HeldTerminalsTests.callAsync(registry, HeldTerminalMethods.resume, name.toJson(), 1);
    await HeldTerminalsTests.callAsync(registry, HeldTerminalMethods.kill, new HeldTerminalSignal(name, null).toJson(), 1);
    const forgotten = await HeldTerminalsTests.callAsync(registry, HeldTerminalMethods.forget, name.toJson(), 1);
    const gone = await Assert.throwsAsync(() => HeldTerminalsTests.callAsync(registry, HeldTerminalMethods.attach, name.toJson(), 1), MethodFailureException);

    Assert.areEqual(JSON.stringify({ exitCode: 0, signal: 15 }), JSON.stringify(exited?.exit?.toJson()));
    Assert.areEqual(`1 terminals.exited ${JSON.stringify({ module: "notes", key: "shell-1", exit: { exitCode: 0, signal: 15 } })}`, sent[0]);
    Assert.areEqual("release /copies/notes", copies.calls[1]);
    Assert.areEqual(0, handle.calls.length);
    Assert.areEqual("Ended", forgotten);
    Assert.areEqual(FailureCode.NotFound, gone.failure.code);
    Assert.areEqual("No pseudo-terminal with the key shell-1 is held.", gone.failure.message);
    Assert.areEqual(0, terminals.count);
    Assert.areEqual(2, changes);
  }

  @TestMethod
  public async forgetsAShellBeforeItsFirstOutputEvenWhenKillingItGivesNoExit(): Promise<void> {
    const copies = new FakeCopies();
    copies.handle = new FakeHandle(0);
    const terminals = new HeldTerminals(copies, process.platform, () => false, () => undefined, HeldTerminalEnderFixture.create());
    const registry = new MethodRegistry();
    terminals.register(registry);
    const starting = Assert.throwsAsync(() => terminals.startAsync(HeldTerminalsTests.start([]), 1), MethodFailureException);
    await HeldTerminalsTests.untilWaitingAsync(copies.handle);

    await HeldTerminalsTests.callAsync(registry, HeldTerminalMethods.forget, HeldTerminalsTests.NAME.toJson(), 1);
    await HeldTerminalsTests.settleAsync();

    Assert.areEqual("kill default", copies.handle.calls.join(","));
    Assert.areEqual(0, terminals.list("notes").length);
    Assert.areEqual(0, terminals.count);
    Assert.areEqual(1, copies.handle.dataListenerCount);
    Assert.areEqual(FailureCode.NotFound, (await starting).failure.code);
    Assert.areEqual("release /copies/notes", copies.calls[1]);
    copies.handle.end({ exitCode: 0 });
    await HeldTerminalsTests.settleAsync();
    Assert.areEqual(2, copies.calls.length);
    copies.handle = new FakeHandle(7);
    Assert.areEqual(7, await terminals.startAsync(HeldTerminalsTests.start([]), 1));
  }

  @TestMethod
  public async forgetsARunningTerminalByEndingItAndAnswersOnceItHasExited(): Promise<void> {
    const copies = new FakeCopies();
    const terminals = new HeldTerminals(copies, "linux", () => false, () => undefined, HeldTerminalEnderFixture.create());
    copies.handle.killsToEnd = 1;
    await terminals.startAsync(HeldTerminalsTests.start([]), 1);
    const first = terminals.attach(HeldTerminalsTests.NAME, 1);
    const registry = new MethodRegistry();
    terminals.register(registry);

    await HeldTerminalsTests.callAsync(registry, HeldTerminalMethods.forget, HeldTerminalsTests.NAME.toJson(), 1);
    copies.handle.emit("unsent");

    Assert.areEqual(42, first.record.processId);
    Assert.areEqual("kill default", copies.handle.calls.join(","));
    Assert.areEqual(0, terminals.count);
    Assert.areEqual(0, terminals.list("notes").length);
  }

  @TestMethod
  public async keepsATerminalThatIsEndingListedAndItsKeyTakenUntilItsEndIsOver(): Promise<void> {
    const copies = new FakeCopies();
    const ender = new RecordingProcessEnderFixture(30_000);
    let changes = 0;
    const terminals = new HeldTerminals(copies, "linux", () => false, () => changes++, HeldTerminalEnderFixture.create(ender));
    copies.handle.killsToEnd = 2;
    await terminals.startAsync(HeldTerminalsTests.start([]), 1);
    const registry = new MethodRegistry();
    terminals.register(registry);

    const forgetting = HeldTerminalsTests.callAsync(registry, HeldTerminalMethods.forget, HeldTerminalsTests.NAME.toJson(), 1);
    while (copies.handle.calls.length === 0)
      await Promise.resolve();
    const whileEnding = [terminals.count, ...terminals.list("notes").map(t => `${t.key} ${t.isEnding}`)];
    const modules = await HeldTerminalsTests.callAsync(registry, HeldTerminalMethods.modules, null, 1);
    const taken = await Assert.throwsAsync(() => terminals.startAsync(HeldTerminalsTests.start([]), 1), MethodFailureException);
    const attached = HeldTerminalAttachment.fromJson(await HeldTerminalsTests.callAsync(registry, HeldTerminalMethods.attach, HeldTerminalsTests.NAME.toJson(), 1));
    const forgettingAgain = HeldTerminalsTests.callAsync(registry, HeldTerminalMethods.forget, HeldTerminalsTests.NAME.toJson(), 1);
    ender.release();
    const outcomes = await Promise.all([forgetting, forgettingAgain]);

    Assert.areEqual(JSON.stringify([1, "shell-1 true"]), JSON.stringify(whileEnding));
    Assert.areEqual("[\"notes\"]", JSON.stringify(modules));
    Assert.areEqual(FailureCode.Conflict, taken.failure.code);
    Assert.isTrue(attached.record.isEnding);
    Assert.areEqual(outcomes[0], outcomes[1]);
    Assert.areEqual(0, terminals.list("notes").length);
    Assert.areEqual("kill default", copies.handle.calls.join(","));
    Assert.areEqual(0, terminals.count);
    Assert.areEqual(3, changes);
  }

  @TestMethod
  public async keepsATerminalItCouldNotEndAndItsKeyTaken(): Promise<void> {
    const copies = new FakeCopies();
    const ender = new RecordingProcessEnderFixture();
    const terminals = new HeldTerminals(copies, "linux", () => false, () => undefined, HeldTerminalEnderFixture.create(ender));
    await terminals.startAsync(HeldTerminalsTests.start([]), 1);
    const registry = new MethodRegistry();
    terminals.register(registry);
    const forget = (): Promise<JsonValue> => HeldTerminalsTests.callAsync(registry, HeldTerminalMethods.forget, HeldTerminalsTests.NAME.toJson(), 1);

    const forgetting = Assert.throwsAsync(forget, MethodFailureException);
    const taken = await Assert.throwsAsync(() => terminals.startAsync(HeldTerminalsTests.start([]), 1), MethodFailureException);
    const failure = await forgetting;
    const kept = terminals.list("notes").map(t => `${t.processId} ${t.isEnding}`).join();
    const countKept = terminals.count;
    copies.handle.killsToEnd = 2;
    await forget();

    Assert.areEqual(FailureCode.Internal, failure.failure.code);
    Assert.areEqual("The pseudo-terminal shell-1 could not be ended, so its program may still run.", failure.failure.message);
    Assert.areEqual(FailureCode.Conflict, taken.failure.code);
    Assert.areEqual("42 false", kept);
    Assert.areEqual(1, countKept);
    Assert.areEqual(0, terminals.count);
  }

  @TestMethod
  public async waitsForTheTerminalsBeingForgottenWhenItEndsAll(): Promise<void> {
    const copies = new FakeCopies();
    const ender = new RecordingProcessEnderFixture(30_000);
    const terminals = new HeldTerminals(copies, "linux", () => false, () => undefined, HeldTerminalEnderFixture.create(ender));
    copies.handle.killsToEnd = 2;
    await terminals.startAsync(HeldTerminalsTests.start([]), 1);
    const registry = new MethodRegistry();
    terminals.register(registry);

    const forgetting = HeldTerminalsTests.callAsync(registry, HeldTerminalMethods.forget, HeldTerminalsTests.NAME.toJson(), 1);
    while (copies.handle.calls.length === 0)
      await Promise.resolve();
    const ending = terminals.endAllAsync();
    const countWhileEnding = terminals.list("notes").filter(t => t.isEnding).length;
    ender.release();
    await ending;
    const countAfter = terminals.count;
    await forgetting;

    Assert.areEqual(1, countWhileEnding);
    Assert.areEqual(0, countAfter);
    Assert.areEqual("kill default", copies.handle.calls.join(","));
    Assert.areEqual(0, terminals.count);
  }

  @TestMethod
  public async startsNothingMoreOnceItEndsAllAndReleasesTheCopyOfAStartUnderWay(): Promise<void> {
    const copies = new FakeCopies();
    const terminals = new HeldTerminals(copies, "linux", () => true, () => undefined, HeldTerminalEnderFixture.create());

    const underWay = Assert.throwsAsync(() => terminals.startAsync(HeldTerminalsTests.start([]), 1), MethodFailureException);
    await terminals.endAllAsync();
    const late = await Assert.throwsAsync(() => terminals.startAsync(HeldTerminalsTests.start([]), 1), MethodFailureException);

    for (const refused of [await underWay, late]) {
      Assert.areEqual(FailureCode.Unavailable, refused.failure.code);
      Assert.areEqual("The terminal host is stopping, so it starts no pseudo-terminal.", refused.failure.message);
    }
    Assert.areEqual(0, copies.spawned.length);
    Assert.areEqual("acquire notes file:///modules/notes/node-pty/lib/index.js|release /copies/notes", copies.calls.join("|"));
    Assert.areEqual(0, terminals.count);
  }

  @TestMethod
  public async endsATerminalWhoseProcessHasNoIdYetAtOnceAndAgainOnceItHasOne(): Promise<void> {
    const copies = new FakeCopies();
    copies.handle = new FakeHandle(0);
    const terminals = new HeldTerminals(copies, "win32", () => true, () => undefined, HeldTerminalEnderFixture.create());
    const starting = Assert.throwsAsync(() => terminals.startAsync(HeldTerminalsTests.start([]), 1), MethodFailureException);
    await HeldTerminalsTests.untilWaitingAsync(copies.handle);

    const ending = terminals.endAllAsync();
    const callsBefore = copies.handle.calls.join(",");
    copies.handle.pid = 7;
    copies.handle.emit("ready");
    const refused = await starting;
    await ending;

    Assert.areEqual("kill default", callsBefore);
    Assert.areEqual("The terminal host is stopping, so it starts no pseudo-terminal.", refused.failure.message);
    Assert.areEqual(2, copies.handle.calls.filter(t => t === "kill default").length, copies.handle.calls.join(","));
    Assert.areEqual(0, terminals.count);
  }

  @TestMethod
  public async endsWhatItHoldsAtOnceAndWaitsNoLongerThanItsLimitForAStartThatNeverEnds(): Promise<void> {
    const copies = new FakeCopies();
    copies.handle.killsToEnd = 1;
    using timers = new MockedTimersFixture(true);
    const terminals = new HeldTerminals(copies, "linux", () => true, () => undefined, HeldTerminalEnderFixture.create());
    await terminals.startAsync(HeldTerminalsTests.start([]), 1);
    copies.isStalled = true;
    void terminals.startAsync(HeldTerminalsTests.start([], null, "shell-2"), 1);

    const ending = terminals.endAllAsync();
    const callsAtOnce = copies.handle.calls.join(",");
    let isEnded = false;
    void ending.then(() => {
      isEnded = true;
    });
    await HeldTerminalsTests.settleAsync();
    timers.tick(999);
    await HeldTerminalsTests.settleAsync();
    const isEndedBefore = isEnded;
    timers.tick(1);
    await HeldTerminalsTests.settleAsync();

    Assert.isFalse(isEndedBefore);
    Assert.isTrue(isEnded);
    Assert.areEqual("kill default", callsAtOnce);
    Assert.areEqual(1, copies.spawned.length);
    Assert.areEqual(0, terminals.list("notes").length);
  }

  private static start(commandArguments: readonly string[], commandLine: string | null = null, key: string = "shell-1"): HeldTerminalStart {
    return new HeldTerminalStart(new HeldTerminalName("notes", key), "file:///modules/notes/node-pty/lib/index.js", "/bin/bash", commandArguments, commandLine,
      80, 24, "/home", { TERM: "xterm" }, false);
  }

  private static async settleAsync(): Promise<void> {
    for (let turn = 0; turn < 5; turn++)
      await new Promise<void>(resolve => setImmediate(resolve));
  }

  private static async untilWaitingAsync(handle: FakeHandle): Promise<void> {
    while (handle.dataListenerCount < 2)
      await new Promise<void>(resolve => setImmediate(resolve));
  }

  private static async callAsync(registry: MethodRegistry, method: QualifiedName, payload: JsonValue, connection: number): Promise<JsonValue> {
    const handler = registry.find(method);
    if (Object.isUndefined(handler))
      throw new Error(`${method.text} is not registered.`);
    return handler.handleAsync(new RequestContext("runtime", payload, new AbortController().signal, connection));
  }
}
