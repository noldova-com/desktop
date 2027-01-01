/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { lstat, mkdir, readdir, readFile, rm, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setImmediate } from "node:timers/promises";

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { Failure, FailureCode, Response, UpdateProcess, UpdateReady } from "@noldova/desktop.protocol";
import {
  BackupSpaceException, CallUnansweredException, ConnectionClosedException, DataDirectory, FolderCreation, Installation, type IProcessStarter, Migration,
  ModuleDatabase, RuntimeBuild, UpdateBarrier, UpdateBarrierState, UpdateBarrierStatus
} from "@noldova/desktop.runtime";
import {
  AppImageRestart, DatabasesNotBackedUpException, type IUpdateTarget, InstallerNotHeldException, InstallerUnsignedException, ProcessesNotExitedException,
  QuitChoice, UpdateHolderNotFoundException, UpdateRefusedException, UpdateRuntimeNotReachedException, UpdateSpaceException, UpdateStop, UpdateStopException, UpdateStopFailedUnexpectedlyException,
  UpdateUnderWayException, UpdateUnsavedException
} from "@noldova/desktop.electron";

import { FailingFileCallFixture } from "../fixtures/failing-file-call.fixture.js";
import { FakeProcessPresence } from "../fixtures/fake-process-presence.fixture.js";
import { FakeRuntimeConnection } from "../fixtures/fake-runtime-connection.fixture.js";
import { FakeUpdateWorkAsker } from "../fixtures/fake-update-work-asker.fixture.js";
import { LinuxLaunchFixture } from "../fixtures/linux-launch.fixture.js";

@TestClass
export class UpdateStopTests {
  private static readonly SELF: number = 4120;
  private static readonly REFUSED: Failure = new Failure(FailureCode.Updating, "Noldova Desktop Sample is preparing to install an update.");

  private readonly presence: FakeProcessPresence = new FakeProcessPresence();
  private readonly connections: Map<string, FakeRuntimeConnection> = new Map();
  private readonly asker: FakeUpdateWorkAsker = new FakeUpdateWorkAsker();
  private readonly waits: number[] = [];
  private readonly lines: string[] = [];
  private readonly changes: Map<string, () => void> = new Map();
  private readonly resumes: Map<string, () => void> = new Map();
  private onWait: ((milliseconds: number, signal?: AbortSignal) => Promise<void> | undefined) | undefined;
  private time: number = 0;
  private onConnect: ((dataDirectory: string) => Promise<void>) | undefined;

  public constructor() {
    this.onWait = undefined;
    this.onConnect = undefined;
  }

  @TestMethod
  public handsOffOnceEveryRuntimeAndProcessHasExitedAndTheOtherMainProcessesHaveQuit(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const first = await this.recordAsync(installation, folder, "first");
      const second = await this.recordAsync(installation, folder, "second");
      const program = new UpdateProcess(7001, 1500, 1501, "program");
      const other = new UpdateProcess(4130, 1500, 1501, "main");
      const self = new UpdateProcess(UpdateStopTests.SELF, 1500, 1501, "main");
      const unconnected = new UpdateProcess(4140, 1500, 1501, "main");
      this.ready(first, [program, other, self]);
      this.ready(second, []);
      this.presence.running.add(7001).add(4130).add(4140).add(UpdateStopTests.SELF);
      await installation.recordMainProcessAsync(self);
      await installation.recordMainProcessAsync(other);
      await installation.recordMainProcessAsync(unconnected);
      const states: string[] = [];
      this.presence.onCheck = t => {
        if (t.processId === 7001 && this.waits.length === 1)
          this.presence.running.delete(7001);
        if ((t.processId === 4130 || t.processId === 4140) && this.waits.length > 1) {
          states.push(`${t.processId} ${JsonReader.parse(String(this.readBarrier(installation))).readString("state")}`);
          this.presence.running.delete(t.processId);
        }
      };
      let handedOff = String.empty;

      const result = await this.create(installation).runAsync("0.3.0", async () => {
        handedOff = await readFile(installation.barrierFile, "utf8");
        return null;
      });

      Assert.isTrue(result.isHandedOff);
      Assert.isTrue(result.isHandoffRecorded);
      Assert.areEqual(JSON.stringify(new UpdateBarrier(new UpdateProcess(UpdateStopTests.SELF, 1500, 1501, "main"), "0.3.0", UpdateBarrierState.HandedOff, null).toJson()), handedOff);
      Assert.areEqual("4130 Closing|4140 Closing", states.join("|"));
      Assert.areEqual("desktop.work|desktop.update|desktop.work|desktop.stop", this.connections.get(first)?.calls.join("|"));
      Assert.areEqual("desktop.work|desktop.update|desktop.work|desktop.stop", this.connections.get(second)?.calls.join("|"));
      Assert.areEqual(JSON.stringify({ policy: "IfIdle" }), JSON.stringify(this.connections.get(first)?.payloads[3]));
      Assert.isTrue([...this.connections.values()].every(t => t.isClosed));
      Assert.areEqual("250|250", this.waits.join("|"));
      Assert.areEqual(1, this.presence.checked.filter(t => t === UpdateStopTests.SELF).length);
      Assert.areEqual(0, this.asker.asked.length);
    });
  }

  @TestMethod
  public stopsNothingWhenATerminalHostRunsThatItWouldNotWaitFor(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const first = await this.recordAsync(installation, folder, "first");
      const unused = await this.recordAsync(installation, folder, "unused");
      this.ready(first, [new UpdateProcess(7001, 1500, 1501, "terminal host")]);
      const asked: string[] = [];
      let isHandedOff = false;
      const stop = this.create(installation, t => t === unused, null, undefined, undefined, async (t, processes) => {
        asked.push(`${t} ${processes.map(u => u.processId).join()}`);
        if (t === unused)
          throw new UpdateRefusedException(t, new Failure(FailureCode.Conflict, "A terminal opened."));
      });

      await Assert.throwsAsync(() => stop.runAsync("0.3.0", async () => {
        isHandedOff = true;
        return null;
      }), UpdateRefusedException);

      Assert.areEqual([`${first} 7001`, `${unused} 7001`].sort().join("|"), asked.sort().join("|"));
      Assert.areEqual("desktop.work|desktop.update", this.connection(first).calls.join("|"));
      Assert.isFalse(isHandedOff);
      Assert.isFalse(existsSync(installation.barrierFile));
    });
  }

  @TestMethod
  public cancelsWithNothingChangedWhenThePersonKeepsTheWork(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const first = await this.recordAsync(installation, folder, "first");
      this.asker.answer = QuitChoice.Cancel;
      this.connection(first).answers.set("desktop.work", Response.success("r", { descriptions: ["A reply"], sequence: 1 }));
      let isHandedOff = false;

      const result = await this.create(installation).runAsync("0.3.0", async () => {
        isHandedOff = true;
        return null;
      });

      Assert.isFalse(result.isHandedOff);
      Assert.isFalse(result.isHandoffRecorded);
      Assert.isFalse(isHandedOff);
      Assert.areEqual(JSON.stringify([[`A reply (${first})`]]), JSON.stringify(this.asker.asked));
      Assert.areEqual("desktop.work", this.connection(first).calls.join("|"));
      Assert.isTrue(this.connection(first).isClosed);
      Assert.isFalse(existsSync(installation.barrierFile));
    });
  }

  @TestMethod
  public stopsAllWorkOnceThePersonChoseStopAndSkipsADirectoryNotInUse(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const first = await this.recordAsync(installation, folder, "first");
      const unused = await this.recordAsync(installation, folder, "unused");
      const idle = await this.recordAsync(installation, folder, "idle");
      this.connection(first).answers.set("desktop.work", Response.success("r", { descriptions: ["A reply"], sequence: 1 }));
      this.ready(first, []);
      this.asker.rereads = true;

      const result = await this.create(installation, t => t === unused).runAsync("0.3.0", () => Promise.resolve(null));

      Assert.isTrue(result.isHandedOff);
      Assert.areEqual(JSON.stringify([[`A reply (${first})`], [`A reply (${first})`]]), JSON.stringify(this.asker.asked));
      Assert.areEqual("desktop.work|desktop.work|desktop.update|desktop.stop", this.connection(first).calls.join("|"));
      Assert.isFalse(this.connections.has(unused));
      Assert.areEqual(JSON.stringify({ policy: "StopWork" }), JSON.stringify(this.connection(first).payloads[3]));
      Assert.areEqual("desktop.work|desktop.work|desktop.update|desktop.stop", this.connection(idle).calls.join("|"));
      Assert.areEqual(JSON.stringify({ policy: "StopWork" }), JSON.stringify(this.connection(idle).payloads[3]));
    });
  }

  @TestMethod
  public dropsTheWorkOfARuntimeThatLeavesWhileThePersonWaits(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const first = await this.recordAsync(installation, folder, "first");
      const second = await this.recordAsync(installation, folder, "second");
      this.connection(first).answers.set("desktop.work", Response.success("r", { descriptions: ["A reply"], sequence: 1 }));
      this.connection(second).answers.set("desktop.work", Response.success("r", { descriptions: ["A command"], sequence: 1 }));
      this.asker.rereads = true;
      this.asker.onAsk = () => {
        this.connection(second).rejection = new ConnectionClosedException();
      };

      const result = await this.create(installation, t => t === second && this.asker.asked.length > 0).runAsync("0.3.0", () => Promise.resolve(null));

      Assert.isTrue(result.isHandedOff);
      Assert.areEqual(JSON.stringify([`A command (${second})`, `A reply (${first})`]), JSON.stringify([...this.asker.asked[0] ?? []].sort()));
      Assert.areEqual(JSON.stringify([`A reply (${first})`]), JSON.stringify(this.asker.asked[1]));
      Assert.isTrue(this.connection(second).isClosed);
      Assert.areEqual("desktop.work|desktop.work", this.connection(second).calls.join("|"));
      Assert.areEqual("desktop.work|desktop.work|desktop.update|desktop.stop", this.connection(first).calls.join("|"));
    });
  }

  @TestMethod
  public stopsTheWorkThatStartedWhileThePersonWaitedOnceTheyChooseStop(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const first = await this.recordAsync(installation, folder, "first");
      this.connection(first).answers.set("desktop.work", Response.success("r", { descriptions: ["A reply"], sequence: 1 }));
      this.asker.rereads = true;
      this.asker.onAsk = () => {
        this.connection(first).answers.set("desktop.work", Response.success("r", { descriptions: ["A reply", "A command"], sequence: 2 }));
      };

      const result = await this.create(installation).runAsync("0.3.0", () => Promise.resolve(null));

      Assert.isTrue(result.isHandedOff);
      Assert.areEqual(JSON.stringify([`A reply (${first})`, `A command (${first})`]), JSON.stringify(this.asker.asked[1]));
      Assert.areEqual("desktop.work|desktop.work|desktop.update|desktop.stop", this.connection(first).calls.join("|"));
      Assert.areEqual(JSON.stringify({ policy: "StopWork" }), JSON.stringify(this.connection(first).payloads[3]));
    });
  }

  @TestMethod
  public wakesTheQuestionOnAChangeEvenOneBeforeItWaitsAndEndsTheWaitWithTheQuestion(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const first = await this.recordAsync(installation, folder, "first");
      this.connection(first).answers.set("desktop.work", Response.success("r", { descriptions: ["A reply"], sequence: 1 }));
      this.asker.answer = QuitChoice.Cancel;
      const outcomes: unknown[] = [];
      this.asker.onQuestion = async (_read, waitForChange) => {
        const question = new AbortController();
        this.change(first);
        await waitForChange(question.signal);
        let isWoken = false;
        const waiting = waitForChange(question.signal).then(() => {
          isWoken = true;
        });
        await setImmediate();
        outcomes.push(isWoken);
        this.change(first);
        await waiting;
        const ended = waitForChange(question.signal).then(() => "woken", () => "ended");
        question.abort();
        outcomes.push(await ended);
        outcomes.push(await waitForChange(question.signal).then(() => "woken", () => "ended"));
      };

      const result = await this.create(installation).runAsync("0.3.0", () => Promise.resolve(null));

      Assert.isFalse(result.isHandedOff);
      Assert.areEqual(JSON.stringify([false, "ended", "ended"]), JSON.stringify(outcomes));
    });
  }

  @TestMethod
  public wakesTheQuestionWhenARuntimeDisconnectsAndDropsItsWork(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const first = await this.recordAsync(installation, folder, "first");
      const second = await this.recordAsync(installation, folder, "second");
      this.connection(first).answers.set("desktop.work", Response.success("r", { descriptions: ["A reply"], sequence: 1 }));
      this.connection(second).answers.set("desktop.work", Response.success("r", { descriptions: ["A command"], sequence: 1 }));
      this.asker.answer = QuitChoice.Cancel;
      const reads: (readonly string[])[] = [];
      this.asker.onQuestion = async (read, waitForChange) => {
        this.connection(second).rejection = new ConnectionClosedException();
        this.change(second);
        await waitForChange(new AbortController().signal);
        reads.push(await read());
      };

      await this.create(installation).runAsync("0.3.0", () => Promise.resolve(null));

      Assert.areEqual(JSON.stringify([[`A reply (${first})`]]), JSON.stringify(reads));
      Assert.isTrue(this.connection(second).isClosed);
    });
  }

  @TestMethod
  public waitsForTheWorkThatStartsBeforeTheHoldAndGoesOnOnceNoneIsLeft(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const first = await this.recordAsync(installation, folder, "first");
      this.report(first, ["A reply"], ["A command"], ["A command"], []);
      this.asker.answer = QuitChoice.Wait;
      const held: boolean[] = [];
      this.asker.onAsk = () => held.push(existsSync(installation.barrierFile));

      const result = await this.create(installation).runAsync("0.3.0", () => Promise.resolve(null));

      Assert.isTrue(result.isHandedOff);
      Assert.areEqual(JSON.stringify([[`A reply (${first})`], [`A command (${first})`]]), JSON.stringify(this.asker.asked));
      Assert.areEqual(JSON.stringify([false, false]), JSON.stringify(held));
      Assert.areEqual("desktop.work|desktop.update|desktop.work|desktop.work|desktop.update|desktop.work|desktop.stop", this.connection(first).calls.join("|"));
      Assert.areEqual(JSON.stringify({ policy: "IfIdle" }), JSON.stringify(this.connection(first).payloads.at(-1)));
      Assert.areEqual(1, this.asker.withdrawals);
    });
  }

  @TestMethod
  public asksAgainOnlyOnceEveryRuntimeRunsOnAfterTheHoldIsGivenUp(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const first = await this.recordAsync(installation, folder, "first");
      const second = await this.recordAsync(installation, folder, "second");
      this.report(first, ["A reply"], ["A command"], ["A command"], []);
      this.asker.answer = QuitChoice.Wait;
      const givenUp = Promise.withResolvers<void>();
      const signals: (AbortSignal | undefined)[] = [];
      this.onWait = (t, signal) => {
        if (t !== 10_000)
          return undefined;
        signals.push(signal);
        givenUp.resolve();
        return new Promise<void>(() => undefined);
      };

      const running = this.create(installation).runAsync("0.3.0", () => Promise.resolve(null));
      await givenUp.promise;
      const isHeld = existsSync(installation.barrierFile);
      this.resumes.get(first)?.();
      await setImmediate();
      const askedBefore = this.asker.asked.length;
      const isEnded = signals[0]?.aborted;
      this.resumes.get(second)?.();
      const result = await running;

      Assert.isFalse(isHeld);
      Assert.areEqual(1, askedBefore);
      Assert.areEqual(false, isEnded);
      Assert.areEqual(true, signals[0]?.aborted);
      Assert.areEqual(2, this.asker.asked.length);
      Assert.isTrue(result.isHandedOff);
    });
  }

  @TestMethod
  public changesNothingWhenThePersonCancelsWhileTheUpdateIsPrepared(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const first = await this.recordAsync(installation, folder, "first");
      this.report(first, ["A reply"], []);
      this.asker.answer = QuitChoice.Wait;
      this.connection(first).onCall = () => {
        if (this.connection(first).calls.at(-1) === "desktop.update")
          this.asker.choice = QuitChoice.Cancel;
      };

      const result = await this.create(installation).runAsync("0.3.0", () => Promise.resolve(null));

      Assert.isFalse(result.isHandedOff);
      Assert.areEqual("desktop.work|desktop.update|desktop.work", this.connection(first).calls.join("|"));
      Assert.isFalse(existsSync(installation.barrierFile));
      Assert.areEqual(1, this.asker.asked.length);
    });
  }

  @TestMethod
  public stopsTheNewWorkWhenThePersonWaitedAndChoosesStopWhileTheUpdateIsPrepared(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const first = await this.recordAsync(installation, folder, "first");
      this.report(first, ["A reply"], ["A command"]);
      this.asker.answer = QuitChoice.Wait;
      this.connection(first).onCall = () => {
        if (this.connection(first).calls.at(-1) === "desktop.update")
          this.asker.choice = QuitChoice.Stop;
      };

      const result = await this.create(installation).runAsync("0.3.0", () => Promise.resolve(null));

      Assert.isTrue(result.isHandedOff);
      Assert.areEqual("desktop.work|desktop.update|desktop.stop", this.connection(first).calls.join("|"));
      Assert.areEqual(JSON.stringify({ policy: "StopWork" }), JSON.stringify(this.connection(first).payloads.at(-1)));
    });
  }

  @TestMethod
  public asksAboutWorkThatStartsRightBeforeTheStopAndFailsOnceAnotherRuntimeHasStopped(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const conflict = Response.failure("r", new Failure(FailureCode.Conflict, "Work is in progress: A command"));
      const first = await this.recordAsync(installation, folder, "first");
      this.report(first, [], [], ["A command"]);
      this.connection(first).answers.set("desktop.stop", conflict);
      this.asker.onAsk = () => this.connection(first).answers.set("desktop.stop", Response.success("r", null));

      const result = await this.create(installation).runAsync("0.3.0", () => Promise.resolve(null));

      Assert.isTrue(result.isHandedOff);
      Assert.areEqual(JSON.stringify([[`A command (${first})`]]), JSON.stringify(this.asker.asked));
      Assert.areEqual("desktop.work|desktop.update|desktop.work|desktop.stop|desktop.work|desktop.update|desktop.stop", this.connection(first).calls.join("|"));
      await installation.releaseAsync();
      this.connections.clear();
      this.asker.choice = null;
      await this.recordAsync(installation, folder, "second");
      this.connection(first).answers.set("desktop.stop", conflict);
      const failure = await this.failAsync(installation, UpdateRefusedException);
      Assert.areEqual(FailureCode.Conflict, failure.failure.code);
      Assert.isFalse(existsSync(installation.barrierFile));
    });
  }

  @TestMethod
  public keepsItsReasonAndLogsABarrierItCannotRemoveEvenWhenItTriesAgain(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const first = await this.recordAsync(installation, folder, "first");
      this.connection(first).answers.set("desktop.update", Response.failure("r", UpdateStopTests.REFUSED));
      using _rm = new FailingFileCallFixture("rm", installation.barrierFile, "EBUSY");

      const failure = await this.failAsync(installation, UpdateRefusedException);

      Assert.areEqual(`The runtime of ${first} could not prepare for the update: Noldova Desktop Sample is preparing to install an update.`, failure.message);
      Assert.areEqual(JSON.stringify([
        `The update's barrier could not be removed after the update stopped, even when tried again: Error: EBUSY: operation failed, rm '${installation.barrierFile}'`
      ]), JSON.stringify(this.lines));
      Assert.areEqual(1000, this.waits.at(-1));
      Assert.isTrue(existsSync(installation.barrierFile));
    });
  }

  @TestMethod
  public removesItsBarrierWhenTheSecondTryWorks(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const first = await this.recordAsync(installation, folder, "first");
      this.connection(first).answers.set("desktop.update", Response.failure("r", UpdateStopTests.REFUSED));
      const rm = new FailingFileCallFixture("rm", installation.barrierFile, "EBUSY");
      this.onWait = () => {
        rm[Symbol.dispose]();
        return undefined;
      };
      try {
        const failure = await this.failAsync(installation, UpdateRefusedException);

        Assert.areEqual(`The runtime of ${first} could not prepare for the update: Noldova Desktop Sample is preparing to install an update.`, failure.message);
        Assert.areEqual("[]", JSON.stringify(this.lines));
        Assert.areEqual(JSON.stringify([1000]), JSON.stringify(this.waits));
        Assert.isFalse(existsSync(installation.barrierFile));
      }
      finally {
        rm[Symbol.dispose]();
      }
    });
  }

  @TestMethod
  public closesTheConnectionsItOpenedWhenAnotherDataDirectoryCannotBeReached(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const first = await this.recordAsync(installation, folder, "first");
      const second = await this.recordAsync(installation, folder, "second");
      const unreachable = new UpdateRuntimeNotReachedException(second);
      this.onConnect = t => t === second ? Promise.reject(unreachable) : Promise.resolve();

      const failure = await this.failAsync(installation, UpdateRuntimeNotReachedException);

      Assert.areEqual(unreachable, failure);
      Assert.isTrue(this.connection(first).isClosed);
      Assert.isFalse(existsSync(installation.barrierFile));
    });
  }

  @TestMethod
  public failsWhenTheWorkCannotBeReadAgainForAnotherReason(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const first = await this.recordAsync(installation, folder, "first");
      this.connection(first).answers.set("desktop.work", Response.success("r", { descriptions: ["A reply"], sequence: 1 }));
      this.asker.rereads = true;
      const invalid = new Error("The frame was not valid.");
      this.asker.onAsk = () => {
        this.connection(first).rejection = invalid;
      };

      const failure = await this.failAsync(installation, UpdateStopFailedUnexpectedlyException);

      Assert.areEqual("The update stopped on an unexpected error.", failure.message);
      Assert.areEqual(invalid, failure.cause);
      Assert.isFalse(existsSync(installation.barrierFile));
    });
  }

  @TestMethod
  public failsWithNothingChangedWhenAnotherUpdateHoldsTheBarrier(): Promise<void> {
    return this.runAsync(async installation => {
      const other = new UpdateBarrier(new UpdateProcess(4130, 1500, 1501, "main"), "0.4.0", UpdateBarrierState.Preparing, null);
      await mkdir(installation.folder, { recursive: true });
      await writeFile(installation.barrierFile, JSON.stringify(other.toJson()));
      this.presence.running.add(4130);

      const failure = await this.failAsync(installation, UpdateUnderWayException);

      Assert.areEqual("Another update of Noldova Desktop Sample is under way.", failure.message);
      Assert.areEqual(JSON.stringify(other.toJson()), this.readBarrier(installation));
    });
  }

  @TestMethod
  public failsWithNothingChangedWhenItCannotFindItsOwnProcessOrARuntimeWillNotSayItsWork(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const first = await this.recordAsync(installation, folder, "first");
      this.presence.isStamping = false;
      const unstamped = await this.failAsync(installation, UpdateHolderNotFoundException);
      this.presence.isStamping = true;
      this.connections.clear();
      this.connection(first).answers.set("desktop.work", Response.failure("r", UpdateStopTests.REFUSED));
      const unread = await this.failAsync(installation, UpdateRefusedException);

      Assert.areEqual("Noldova Desktop Sample could not find its own process in the process table.", unstamped.message);
      Assert.areEqual(`The runtime of ${first} could not prepare for the update: Noldova Desktop Sample is preparing to install an update.`, unread.message);
      Assert.isFalse(existsSync(installation.barrierFile));
    });
  }

  @TestMethod
  public asksAboutTheWorkOfARuntimeThatStartsMeanwhile(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const first = await this.recordAsync(installation, folder, "first");
      const late = join(folder, "late");
      await mkdir(late);
      this.connection(late).answers.set("desktop.work", Response.success("r", { descriptions: ["A command"], sequence: 1 }));
      this.onConnect = async t => {
        if (t === first)
          await installation.recordAsync(late);
      };

      const result = await this.create(installation).runAsync("0.3.0", () => Promise.resolve(null));

      Assert.isTrue(result.isHandedOff);
      Assert.areEqual(JSON.stringify([[`A command (${late})`]]), JSON.stringify(this.asker.asked));
      Assert.isTrue(this.connection(first).isClosed && this.connection(late).isClosed);
      Assert.areEqual("desktop.work|desktop.update|desktop.work|desktop.work|desktop.update|desktop.stop", this.connection(first).calls.join("|"));
      Assert.areEqual("desktop.update|desktop.work|desktop.work|desktop.update|desktop.stop", this.connection(late).calls.join("|"));
      Assert.areEqual(JSON.stringify({ policy: "StopWork" }), JSON.stringify(this.connection(late).payloads.at(-1)));
    });
  }

  @TestMethod
  public stopsTheWorkThatStartsAfterThePersonChoseStop(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const first = await this.recordAsync(installation, folder, "first");
      this.report(first, ["A reply"], ["A reply", "A command"]);

      const result = await this.create(installation).runAsync("0.3.0", () => Promise.resolve(null));

      Assert.isTrue(result.isHandedOff);
      Assert.areEqual(1, this.asker.asked.length);
      Assert.areEqual("desktop.work|desktop.update|desktop.stop", this.connection(first).calls.join("|"));
      Assert.areEqual(JSON.stringify({ policy: "StopWork" }), JSON.stringify(this.connection(first).payloads.at(-1)));
    });
  }

  @TestMethod
  public failsAndLetsEverythingResumeWhenARecordedMainProcessDoesNotQuitInTime(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      await this.recordAsync(installation, folder, "first");
      await installation.recordMainProcessAsync(new UpdateProcess(4140, 1500, 1501, "main"));
      this.presence.running.add(4140);

      const failure = await this.failAsync(installation, ProcessesNotExitedException);

      Assert.areEqual("These programs were still running after 10 seconds: Noldova Desktop Sample.", failure.message);
      Assert.isFalse(existsSync(installation.barrierFile));
    });
  }

  @TestMethod
  public failsAndLetsEverythingResumeWhenARuntimeRefusesOrSomethingDidNotSave(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const first = await this.recordAsync(installation, folder, "first");
      this.connection(first).answers.set("desktop.update", Response.failure("r", UpdateStopTests.REFUSED));
      const refused = await this.failAsync(installation, UpdateRefusedException);
      this.connections.clear();
      this.connection(first).answers.set("desktop.update", Response.success("r", new UpdateReady(["Notes couldn't save", "A cli client did not answer in time."], []).toJson()));
      const unsaved = await this.failAsync(installation, UpdateUnsavedException);
      this.connections.clear();
      this.ready(first, []);
      this.connection(first).answers.set("desktop.stop", Response.failure("r", UpdateStopTests.REFUSED));
      const unstopped = await this.failAsync(installation, UpdateRefusedException);

      Assert.areEqual(`The runtime of ${first} could not prepare for the update: Noldova Desktop Sample is preparing to install an update.`, refused.message);
      Assert.areEqual("Not everything was saved: Notes couldn't save; A cli client did not answer in time.", unsaved.message);
      Assert.areEqual(`The runtime of ${first} could not prepare for the update: Noldova Desktop Sample is preparing to install an update.`, unstopped.message);
      Assert.isFalse(existsSync(installation.barrierFile));
    });
  }

  @TestMethod
  public failsAndLetsEverythingResumeWhenAProcessDoesNotExitInTimeOrCannotBeChecked(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const first = await this.recordAsync(installation, folder, "first");
      this.ready(first, [new UpdateProcess(7001, 1500, 1501, "program", "node")]);
      this.presence.running.add(7001);
      const late = await this.failAsync(installation, ProcessesNotExitedException);
      const waited = this.waits.length;
      this.connections.clear();
      this.ready(first, []);
      const unreadable = new Error("ps exited with code 1.");
      this.presence.failure = unreadable;
      const unchecked = await this.failAsync(installation, UpdateStopFailedUnexpectedlyException);

      Assert.areEqual("These programs were still running after 28 seconds: node.", late.message);
      Assert.areEqual(112, waited);
      Assert.areEqual("The update stopped on an unexpected error.", unchecked.message);
      Assert.areEqual(unreadable, unchecked.cause);
      Assert.isFalse(existsSync(installation.barrierFile));
    });
  }

  @TestMethod
  public goesOnWhenTheRuntimeEndsBeforeItAnswersTheStop(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const first = await this.recordAsync(installation, folder, "first");
      this.presence.running.add(9000);
      this.dropAt("desktop.stop", first);
      this.presence.onCheck = t => {
        if (this.waits.length > 0)
          this.presence.running.delete(t.processId);
      };

      const result = await this.create(installation).runAsync("0.3.0", () => Promise.resolve(null));

      Assert.isTrue(result.isHandedOff);
      Assert.areEqual("250", this.waits.join("|"));
      Assert.areEqual(`The runtime of ${first} closed or didn't answer when it was asked to stop, so its process decides: ${String(new ConnectionClosedException())}`,
        this.lines.join("|"));
    });
  }

  @TestMethod
  public namesTheRuntimeThatRunsOnAfterItsConnectionClosedDuringTheStop(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const first = await this.recordAsync(installation, folder, "first");
      this.presence.running.add(9000);
      this.dropAt("desktop.stop", first);

      const failure = await this.failAsync(installation, ProcessesNotExitedException);

      Assert.areEqual("These programs were still running after 28 seconds: runtime 9000.", failure.message);
      Assert.isFalse(existsSync(installation.barrierFile));
    });
  }

  @TestMethod
  public goesOnWhenARuntimeEndsBeforeItAnswersThatItIsReady(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const first = await this.recordAsync(installation, folder, "first");
      const second = await this.recordAsync(installation, folder, "second");
      this.dropAt("desktop.update", first);

      const result = await this.create(installation, t => t === first && !this.connection(first).isConnected).runAsync("0.3.0", () => Promise.resolve(null));

      Assert.isTrue(result.isHandedOff);
      Assert.areEqual("desktop.work|desktop.update", this.connection(first).calls.join("|"));
      Assert.areEqual("desktop.work|desktop.update|desktop.work|desktop.stop", this.connection(second).calls.join("|"));
    });
  }

  @TestMethod
  public preparesTheRuntimeThatHoldsTheTerminalsOfOneThatEnded(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const first = await this.recordAsync(installation, folder, "first");
      const ended = this.connection(first);
      this.dropAt("desktop.update", first, () => {
        this.connections.delete(first);
        this.ready(first, [new UpdateProcess(7001, 1500, 1501, "terminal host")]);
      });
      this.presence.running.add(7001);
      this.presence.onCheck = t => {
        if (this.waits.length > 0)
          this.presence.running.delete(t.processId);
      };

      const result = await this.create(installation).runAsync("0.3.0", () => Promise.resolve(null));

      Assert.isTrue(result.isHandedOff);
      Assert.isTrue(ended.isClosed);
      Assert.areEqual("desktop.update|desktop.work|desktop.stop", this.connection(first).calls.join("|"));
      Assert.areEqual("250", this.waits.join("|"));
      Assert.isTrue(this.presence.checked.includes(7001));
    });
  }

  @TestMethod
  public closesTheRuntimeThatTookTheEndedOnesPlaceAfterAnotherRefused(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const first = await this.recordAsync(installation, folder, "first");
      const second = await this.recordAsync(installation, folder, "second");
      this.connection(first).answers.set("desktop.update", Response.failure("r", UpdateStopTests.REFUSED));
      this.presence.running.add(9000);
      this.dropAt("desktop.update", second, () => {
        this.connections.delete(second);
        this.ready(second, []);
      });
      this.onWait = async () => {
        for (let turn = 0; turn < 10_000 && !this.connection(first).isClosed; turn++)
          await setImmediate();
        this.presence.running.delete(9000);
      };

      const failure = await this.failAsync(installation, UpdateRefusedException);

      Assert.isTrue(failure.message.includes(UpdateStopTests.REFUSED.message), failure.message);
      Assert.areEqual("250", this.waits.join("|"));
      Assert.areEqual("desktop.update", this.connection(second).calls.join("|"));
      Assert.isTrue(this.connection(first).isClosed);
      Assert.isTrue(this.connection(second).isClosed);
      Assert.isFalse(existsSync(installation.barrierFile));
    });
  }

  @TestMethod
  public saysWhichRuntimeCannotBeReachedWhenItRunsOnWithoutAnswering(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const first = await this.recordAsync(installation, folder, "first");
      this.presence.running.add(9000);
      this.dropAt("desktop.update", first);
      const closed = await this.failAsync(installation, UpdateRuntimeNotReachedException);
      const waited = this.time;
      this.connections.clear();
      const unanswered = new CallUnansweredException("desktop.update");
      this.connection(first).deferred.set("desktop.update", () => Promise.reject(unanswered));
      const busy = await this.failAsync(installation, UpdateRuntimeNotReachedException);
      this.connections.clear();
      let reads = 0;
      this.connection(first).deferred.set("desktop.work", () => reads++ === 0
        ? Promise.resolve(Response.success("r", { descriptions: [], sequence: 0 }))
        : Promise.reject(unanswered));
      const unread = await this.failAsync(installation, UpdateRuntimeNotReachedException);

      Assert.areEqual(`Noldova Desktop Sample couldn't reach the runtime of ${first} to stop it for the update.`, closed.message);
      Assert.areEqual(closed.message, busy.message);
      Assert.areEqual(unanswered, busy.cause);
      Assert.areEqual(closed.message, unread.message);
      Assert.areEqual(10_000, waited);
      Assert.areEqual(waited, this.time);
      Assert.isFalse(existsSync(installation.barrierFile));
    });
  }

  @TestMethod
  public failsWhenTheEndedRuntimesProcessCannotBeCheckedOrTheStopFailsForAnotherReason(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const first = await this.recordAsync(installation, folder, "first");
      this.dropAt("desktop.update", first);
      const unreadable = new Error("ps exited with code 1.");
      this.presence.failure = unreadable;
      const unchecked = await this.failAsync(installation, UpdateStopFailedUnexpectedlyException);
      this.presence.failure = null;
      this.connections.clear();
      const invalid = new Error("The frame was not valid.");
      this.connection(first).deferred.set("desktop.stop", () => Promise.reject(invalid));
      const unstopped = await this.failAsync(installation, UpdateStopFailedUnexpectedlyException);

      Assert.areEqual(unreadable, unchecked.cause);
      Assert.areEqual(invalid, unstopped.cause);
    });
  }

  @TestMethod
  public goesOnWhenAPreparedRuntimeEndsBeforeItsWorkIsReadAgain(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const first = await this.recordAsync(installation, folder, "first");
      let reads = 0;
      this.connection(first).deferred.set("desktop.work", () => reads++ === 0
        ? Promise.resolve(Response.success("r", { descriptions: [], sequence: 0 }))
        : this.drop(first));
      this.connection(first).deferred.set("desktop.stop", () => this.drop(first));

      const result = await this.create(installation).runAsync("0.3.0", () => Promise.resolve(null));

      Assert.isTrue(result.isHandedOff);
      Assert.areEqual("desktop.work|desktop.update|desktop.work|desktop.stop", this.connection(first).calls.join("|"));
    });
  }

  @TestMethod
  public waitsForARuntimeWhoseStopTakesAsLongAsItsProgramsStopMayTake(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const first = await this.recordAsync(installation, folder, "first");
      this.ready(first, [new UpdateProcess(7001, 1500, 1501, "program")]);
      this.presence.running.add(9000).add(7001);
      this.presence.onCheck = t => {
        if (this.time >= 18_000)
          this.presence.running.delete(t.processId);
      };

      const result = await this.create(installation).runAsync("0.3.0", () => Promise.resolve(null));

      Assert.isTrue(result.isHandedOff);
      Assert.areEqual(72, this.waits.length);
      Assert.isFalse(this.presence.running.has(9000));
    });
  }

  @TestMethod
  public recordsTheProcessThatTookTheHandoffSoTheBarrierHoldsWhileItRuns(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      await this.recordAsync(installation, folder, "first");

      const result = await this.create(installation).runAsync("0.3.0", () => Promise.resolve(5200));

      Assert.isTrue(result.isHandedOff);
      Assert.isTrue(result.isHandoffRecorded);
      Assert.areEqual(JSON.stringify(new UpdateBarrier(
        new UpdateProcess(UpdateStopTests.SELF, 1500, 1501, "main"), "0.3.0", UpdateBarrierState.HandedOff, new UpdateProcess(5200, 1500, 1501, "handoff")).toJson()), this.readBarrier(installation));
    });
  }

  @TestMethod
  public keepsTheBarrierWithoutItsHandoffWhenThatProcessHasAlreadyEnded(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      await this.recordAsync(installation, folder, "first");
      this.presence.unstampedRoles.add("handoff");

      const result = await this.create(installation).runAsync("0.3.0", () => Promise.resolve(5200));

      Assert.isTrue(result.isHandedOff);
      Assert.isTrue(result.isHandoffRecorded);
      Assert.areEqual(JSON.stringify(new UpdateBarrier(new UpdateProcess(UpdateStopTests.SELF, 1500, 1501, "main"), "0.3.0", UpdateBarrierState.HandedOff, null).toJson()), this.readBarrier(installation));
    });
  }

  @TestMethod
  public reportsAndLogsAHandoffWhoseProcessCannotBeRead(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const root = await this.recordAsync(installation, folder, "first");
      UpdateStopTests.writeDatabase(join(root, "desktop.sqlite"));
      this.presence.onStamp = t => {
        if (t[0]?.[1] === "handoff")
          throw new Error("The process table could not be read.");
      };

      const result = await this.create(installation).runAsync("0.3.0", () => Promise.resolve(5200));

      Assert.isTrue(result.isHandedOff);
      Assert.isFalse(result.isHandoffRecorded);
      Assert.isTrue(this.lines.includes("The process that took over the update could not be read to record it in the update's barrier: Error: The process table could not be read."));
      Assert.areEqual(JSON.stringify(new UpdateBarrier(new UpdateProcess(UpdateStopTests.SELF, 1500, 1501, "main"), "0.3.0", UpdateBarrierState.HandedOff, null).toJson()), this.readBarrier(installation));
      Assert.areEqual("desktop-before-update-<time>.sqlite", await UpdateStopTests.listBackupsAsync(root));
      Assert.isFalse((await readdir(join(root, "backups"))).some(t => t.endsWith("-source")));
    });
  }

  @TestMethod
  public reportsAHandoffWhoseProcessTheBarrierCannotRecord(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const root = await this.recordAsync(installation, folder, "first");
      UpdateStopTests.writeDatabase(join(root, "desktop.sqlite"));
      this.presence.onStamp = t => {
        if (t[0]?.[1] === "handoff")
          rmSync(installation.folder, { recursive: true, force: true });
      };

      const result = await this.create(installation).runAsync("0.3.0", () => Promise.resolve(5200));

      Assert.isTrue(result.isHandedOff);
      Assert.isFalse(result.isHandoffRecorded);
      Assert.isFalse(existsSync(installation.barrierFile));
      Assert.areEqual("desktop-before-update-<time>.sqlite", await UpdateStopTests.listBackupsAsync(root));
      Assert.isFalse((await readdir(join(root, "backups"))).some(t => t.endsWith("-source")));
    });
  }

  @TestMethod
  public startsTheAppImageRestartOnceHandedOffAndBeforeTheHandoff(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      using _launch = new LinuxLaunchFixture();
      await this.recordAsync(installation, folder, "first");
      const steps: string[] = [];
      const restart = UpdateStopTests.createRestart(async () => {
        steps.push(`restart ${JsonReader.parse(await readFile(installation.barrierFile, "utf8")).readString("state")}`);
        return 0x3fffffff;
      });

      const result = await this.create(installation, undefined, restart).runAsync("0.3.0", () => {
        steps.push("handoff");
        return Promise.resolve(null);
      });

      Assert.isTrue(result.isHandedOff);
      Assert.areEqual("restart HandedOff|handoff", steps.join("|"));
    });
  }

  @TestMethod
  public endsTheAppImageRestartWhenTheHandoffFails(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      using _launch = new LinuxLaunchFixture();
      await this.recordAsync(installation, folder, "first");
      const waiting = spawn(process.execPath, ["-e", "setInterval(() => undefined, 1000)"], { stdio: "ignore" });
      await once(waiting, "spawn");
      const exited = once(waiting, "exit");

      const refusal = new InstallerUnsignedException("setup.exe", "the signature is not trusted");

      const failure = await Assert.throwsAsync(() => this.create(installation, undefined, UpdateStopTests.createRestart(() => Promise.resolve(Number(waiting.pid))))
        .runAsync("0.3.0", () => Promise.reject(refusal)), InstallerUnsignedException);
      await exited;

      Assert.areEqual(refusal, failure);
      Assert.isNotNull(waiting.exitCode ?? waiting.signalCode);
      Assert.isFalse(existsSync(installation.barrierFile));
    });
  }

  @TestMethod
  public failsWithoutHandingOffWhenTheAppImageRestartCannotStart(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      using _launch = new LinuxLaunchFixture();
      await this.recordAsync(installation, folder, "first");
      let isCalled = false;
      const missing = new Error("Bash is missing.");

      const failure = await Assert.throwsAsync(() => this.create(installation, undefined, UpdateStopTests.createRestart(() => Promise.reject(missing)))
        .runAsync("0.3.0", () => {
          isCalled = true;
          return Promise.resolve(null);
        }), UpdateStopFailedUnexpectedlyException);

      Assert.areEqual("The update stopped on an unexpected error.", failure.message);
      Assert.areEqual(missing, failure.cause);
      Assert.isFalse(isCalled);
      Assert.isFalse(existsSync(installation.barrierFile));
    });
  }

  @TestMethod
  public removesTheBarrierWhenTheHandoffFails(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      await this.recordAsync(installation, folder, "first");

      const failure = await Assert.throwsAsync(() => this.create(installation)
        .runAsync("0.3.0", () => Promise.reject(new InstallerNotHeldException(32))), InstallerNotHeldException);

      Assert.areEqual("The update's installer couldn't be held unchanged for its start (Windows error 32).", failure.message);
      Assert.isFalse(existsSync(installation.barrierFile));
    });
  }

  @TestMethod
  public leavesNoReusableCopyWhenTheHandoffFailsAndTheDatabaseChangesRightAway(): Promise<void> {
    return this.checkMigrationBackupAsync(false);
  }

  @TestMethod
  public copiesTheWriteOfAnotherInstallationBetweenTheUpdateBackupAndHandoff(): Promise<void> {
    return this.checkMigrationBackupAsync(true);
  }

  @TestMethod
  public leavesNoReusableCopyAcrossAnInterruptedBarrierRelease(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const root = await this.recordAsync(installation, folder, "first");
      UpdateStopTests.writeDatabase(join(root, "desktop.sqlite"));
      {
        using _rm = new FailingFileCallFixture("rm", installation.barrierFile, "EBUSY");
        await Assert.throwsAsync(() => this.create(installation).runAsync("0.3.0", () => Promise.reject(new InstallerNotHeldException(32))), InstallerNotHeldException);
      }

      const recovered = new Installation(installation.folder, () => Promise.resolve(false));
      Assert.areEqual(UpdateBarrierStatus.Unfinished, await recovered.checkAsync("0.2.0"));
      Assert.areEqual("desktop-before-update-<time>.sqlite", await UpdateStopTests.listBackupsAsync(root));
      Assert.isFalse(existsSync(join(root, "desktop.sqlite-update-reuse")));
      Assert.isFalse((await readdir(join(root, "backups"))).some(t => t.endsWith("-source")));
      Assert.isTrue(await recovered.removeAsync(String(await recovered.readTextAsync())));
      Assert.areEqual(UpdateBarrierStatus.None, await recovered.checkAsync("0.2.0"));
    });
  }

  @TestMethod
  public backsUpTheDatabasesOfEveryRecordedDataDirectoryBeforeTheHandoff(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const first = await this.recordAsync(installation, folder, "first");
      const unused = await this.recordAsync(installation, folder, "unused");
      const empty = await this.recordAsync(installation, folder, "empty");
      for (const root of [first, unused])
        UpdateStopTests.writeDatabase(join(root, "desktop.sqlite"));
      let backups = String.empty;

      const result = await this.create(installation, t => t === unused).runAsync("0.3.0", async () => {
        Assert.isFalse((await readdir(join(first, "backups"))).some(t => t.endsWith("-source")));
        backups = (await Promise.all([first, unused, empty].map(t => UpdateStopTests.listBackupsAsync(t)))).join("|");
        return null;
      });

      Assert.isTrue(result.isHandedOff);
      Assert.areEqual("desktop-before-update-<time>.sqlite|desktop-before-update-<time>.sqlite|", backups);
      for (const root of [first, unused])
        Assert.isFalse((await readdir(join(root, "backups"))).some(t => t.endsWith("-source")));
    });
  }

  @TestMethod
  public backsUpOnceEveryRuntimeHasStoppedAndExitedWhileTheBarrierHolds(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const first = await this.recordAsync(installation, folder, "first");
      const unused = await this.recordAsync(installation, folder, "unused");
      const steps: string[] = [];

      const result = await this.create(installation, t => t === unused, null, t => {
        const barrier = JsonReader.parse(String(this.readBarrier(installation))).readString("state");
        steps.push(`${t === first ? "first" : "unused"} ${this.connection(first).calls.at(-1) ?? String.empty} ${String(this.presence.checked.includes(9000))} ${barrier}`);
        return Promise.resolve();
      }).runAsync("0.3.0", () => Promise.resolve(null));

      Assert.isTrue(result.isHandedOff);
      Assert.areEqual("first desktop.stop true Preparing|unused desktop.stop true Preparing", steps.join("|"));
    });
  }

  @TestMethod
  public failsAndLetsEverythingResumeWhenADataDirectoryCannotBeBackedUp(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      await this.recordAsync(installation, folder, "first");
      await this.recordAsync(installation, folder, "second");
      const full = new Error("The disk is full.");
      const tried: string[] = [];
      let isHandedOff = false;

      const failure = await Assert.throwsAsync(() => this.create(installation, () => false, null, t => {
        tried.push(t);
        return Promise.reject(full);
      }).runAsync("0.3.0", () => {
        isHandedOff = true;
        return Promise.resolve(null);
      }), DatabasesNotBackedUpException);

      Assert.areEqual(`Noldova Desktop Sample couldn't back up the databases of ${tried.join(",")}, so the update didn't start: The disk is full.`, failure.message);
      Assert.areEqual(full, failure.cause);
      Assert.isFalse(isHandedOff);
      Assert.isFalse(existsSync(installation.barrierFile));
    });
  }

  @TestMethod
  public startsNoCopyWhenTheDriveLacksTheSpaceForAllOfThem(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const roots = [await this.recordAsync(installation, folder, "first"), await this.recordAsync(installation, folder, "second")];
      const backups = join(folder, "backups");
      const short = new BackupSpaceException(join(folder, "desktop.sqlite"), backups, 2_480_000_000, 1_900_000_000);
      const measured: string[] = [];
      const copied: string[] = [];

      const failure = await Assert.throwsAsync(() => this.create(installation, () => false, null, t => Promise.resolve(copied.push(t)), t => {
        measured.push(...t);
        return Promise.reject(short);
      }).runAsync("0.3.0", () => Promise.resolve(null)), UpdateSpaceException);

      Assert.areEqual(`Noldova Desktop Sample needs more disk space for the update, so it didn't start and nothing was changed. The drive with ${backups} `
        + "needs at least 2,480 MB free, and it has 1,900 MB now. Free up some space, then choose Restart to update again.", failure.message);
      Assert.areEqual([...roots].sort().join(), measured.sort().join());
      Assert.areEqual(0, copied.length);
      Assert.isFalse(existsSync(installation.barrierFile));
    });
  }

  @TestMethod
  public saysTheSameWhenTheDriveFillsUpBeforeALaterCopy(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      await this.recordAsync(installation, folder, "first");
      const short = new BackupSpaceException(join(folder, "desktop.sqlite"), folder, 2, 1);

      const failure = await Assert.throwsAsync(() => this.create(installation, () => false, null, () => Promise.reject(short))
        .runAsync("0.3.0", () => Promise.resolve(null)), UpdateSpaceException);

      Assert.areEqual(short, failure.cause);
    });
  }

  @TestMethod
  public namesTheReasonABackupFailedWhenItIsNotAnError(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const first = await this.recordAsync(installation, folder, "first");

      const failure = await Assert.throwsAsync(() => this.create(installation, () => false, null, () => Promise.reject("busy"))
        .runAsync("0.3.0", () => Promise.resolve(null)), DatabasesNotBackedUpException);

      Assert.areEqual(`Noldova Desktop Sample couldn't back up the databases of ${first}, so the update didn't start: busy`, failure.message);
      Assert.isFalse(existsSync(installation.barrierFile));
    });
  }

  @TestMethod
  public logsAHandoffItCannotRecordInTheBarrier(): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      await this.recordAsync(installation, folder, "first");
      this.presence.onStamp = t => {
        if (t[0]?.[1] === "handoff")
          rmSync(installation.folder, { recursive: true, force: true });
      };

      const result = await this.create(installation).runAsync("0.3.0", () => Promise.resolve(5200));

      Assert.isTrue(result.isHandedOff);
      Assert.isFalse(result.isHandoffRecorded);
      Assert.areEqual(1, this.lines.length);
      Assert.isTrue(this.lines[0]?.startsWith("The process that took over the update could not be recorded in the update's barrier: ") === true, JSON.stringify(this.lines));
    });
  }

  private static writeDatabase(file: string): void {
    const database = new DatabaseSync(file);
    try {
      database.exec("CREATE TABLE notes (text TEXT) STRICT; INSERT INTO notes VALUES ('kept');");
    }
    finally {
      database.close();
    }
  }

  private static async listBackupsAsync(root: string): Promise<string> {
    const folder = join(root, "backups");
    const names = existsSync(folder) ? await readdir(folder) : [];
    return names.filter(t => t.endsWith(".sqlite")).map(t => t.replace(/\d{8}T\d{6}Z/, "<time>")).join(",");
  }

  private static createRestart(startAsync: () => Promise<number>): AppImageRestart | null {
    const starter: IProcessStarter = { startAsync };
    return AppImageRestart.find("linux", { APPIMAGE: "/home/person/Noldova Desktop Sample.AppImage", APPDIR: "/tmp/.mount_AbCdEf" }, "/tmp/.mount_AbCdEf/noldova-desktop", [], starter, UpdateStopTests.SELF,
      "/tmp/restart.log");
  }

  private create(
    installation: Installation,
    isUnused: (dataDirectory: string) => boolean = () => false,
    restart: AppImageRestart | null = null,
    backUpAsync?: (dataDirectory: string) => Promise<unknown>,
    requireSpaceAsync?: (dataDirectories: readonly string[]) => Promise<void>,
    requireListedAsync?: (dataDirectory: string, processes: readonly UpdateProcess[]) => Promise<void>): UpdateStop {
    return new UpdateStop(
      installation,
      this.presence,
      async (t, onChange, onResumed) => {
        this.changes.set(t, onChange);
        this.resumes.set(t, onResumed);
        await this.onConnect?.(t);
        return isUnused(t) ? null : this.target(t);
      },
      this.asker,
      UpdateStopTests.SELF,
      "0.2.0",
      () => this.time,
      (t, signal) => {
        this.waits.push(t);
        this.time += t;
        return this.onWait?.(t, signal) ?? Promise.resolve();
      },
      restart,
      t => this.lines.push(t),
      backUpAsync,
      requireSpaceAsync,
      requireListedAsync);
  }

  private dropAt(method: string, dataDirectory: string, onDrop: () => void = () => undefined): void {
    this.connection(dataDirectory).deferred.set(method, () => {
      const dropped = this.drop(dataDirectory);
      onDrop();
      return dropped;
    });
  }

  private drop(dataDirectory: string): Promise<Response> {
    this.connection(dataDirectory).close();
    return Promise.reject(new ConnectionClosedException());
  }

  private report(dataDirectory: string, ...readings: (readonly string[])[]): void {
    this.connection(dataDirectory).deferred.set("desktop.work", () => Promise.resolve(Response.success("r", { descriptions: [...readings.shift() ?? []], sequence: 1 })));
  }

  private change(dataDirectory: string): void {
    this.changes.get(dataDirectory)?.();
  }

  private target(dataDirectory: string): IUpdateTarget {
    return { dataDirectory, runtime: new UpdateProcess(9000, 1500, 1501, "runtime"), connection: this.connection(dataDirectory) };
  }

  private connection(dataDirectory: string): FakeRuntimeConnection {
    const existing = this.connections.get(dataDirectory);
    if (!Object.isUndefined(existing))
      return existing;
    const connection = new FakeRuntimeConnection();
    connection.answers.set("desktop.update", Response.success("r", new UpdateReady([], []).toJson()));
    this.connections.set(dataDirectory, connection);
    return connection;
  }

  private ready(dataDirectory: string, processes: readonly UpdateProcess[]): void {
    this.connection(dataDirectory).answers.set("desktop.update", Response.success("r", new UpdateReady([], processes).toJson()));
  }

  private readBarrier(installation: Installation): string | null {
    return existsSync(installation.barrierFile) ? readFileSync(installation.barrierFile, "utf8") : null;
  }

  private checkMigrationBackupAsync(duringHandoff: boolean): Promise<void> {
    return this.runAsync(async (installation, folder) => {
      const root = await this.recordAsync(installation, folder, "first");
      const directory = new DataDirectory(root);
      const file = directory.locateModuleDatabase("notes");
      const notes = new Migration("create-notes", ["CREATE TABLE notes (title TEXT NOT NULL) STRICT"]);
      const tags = new Migration("create-tags", ["CREATE TABLE tags (name TEXT) STRICT"]);
      const moment = new Date("2026-10-01T07:08:09Z");
      (await ModuleDatabase.openAsync(directory, "notes", [notes])).close();
      await utimes(file, moment, moment);
      const before = await lstat(file, { bigint: true });

      const writeAsync = async (): Promise<void> => {
        using changed = await ModuleDatabase.openAsync(directory, "notes", [notes]);
        changed.run("INSERT INTO notes (title) VALUES (?)", "Later");
      };
      if (duringHandoff) {
        await this.create(installation).runAsync(RuntimeBuild.identity.productVersion, async () => {
          await writeAsync();
          await utimes(file, moment, moment);
          return null;
        });
      }
      else {
        await Assert.throwsAsync(() => this.create(installation).runAsync("0.3.0", () => Promise.reject(new InstallerNotHeldException(32))), InstallerNotHeldException);
        Assert.isFalse(existsSync(installation.barrierFile));
        await writeAsync();
        await utimes(file, moment, moment);
      }
      const after = await lstat(file, { bigint: true });
      Assert.areEqual(before.size, after.size);
      Assert.areEqual(before.mtimeNs, after.mtimeNs);
      Assert.isFalse(existsSync(`${file}-update-reuse`));
      Assert.isFalse((await readdir(directory.backupsFolder)).some(t => t.endsWith("-source")));

      using migrated = await ModuleDatabase.openAsync(directory, "notes", [notes, tags]);
      const copy = new DatabaseSync(String(migrated.backup), { readOnly: true });
      try {
        Assert.areEqual("Later", copy.prepare("SELECT title FROM notes").get()?.["title"]);
      }
      finally {
        copy.close();
      }
    });
  }

  private async recordAsync(installation: Installation, folder: string, name: string): Promise<string> {
    const root = join(folder, name);
    await mkdir(root);
    await installation.recordAsync(root);
    return root;
  }

  private async failAsync<TException extends UpdateStopException>(installation: Installation, type: new (...arguments_: never[]) => TException): Promise<TException> {
    return await Assert.throwsAsync(() => this.create(installation).runAsync("0.3.0", () => Promise.resolve(null)), type);
  }

  private async runAsync(test: (installation: Installation, folder: string) => Promise<void>): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-update-stop-");
    try {
      await test(new Installation(join(folder, "installation"), t => this.presence.isRunningAsync(t)), folder);
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }
}
