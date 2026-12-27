/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { setImmediate as yieldTurn } from "node:timers/promises";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { Cancel, CommandRun, FailureCode, Handshake, QualifiedName, Request, ShellEvents, ShellMethods, StopPolicy, StopRequest } from "@noldova/desktop.protocol";
import { Endpoint, RuntimeBuild } from "@noldova/desktop.runtime";

import { EventAndResponseFixture } from "../../fixtures/event-and-response.fixture.js";
import { ModuleSourceFixture } from "../../fixtures/module-source.fixture.js";
import { RawConnectionFixture } from "../../fixtures/raw-connection.fixture.js";
import { RuntimeHostFixture } from "../../fixtures/runtime-host.fixture.js";
import { TestStepFixture } from "../../fixtures/test-step.fixture.js";
import { UpdateBarrierFixture } from "../../fixtures/update-barrier.fixture.js";
import { WaitFixture } from "../../fixtures/wait.fixture.js";

@TestClass
export class StopMethodTests {
  @TestMethod
  public reportsAModulesWorkAndStopsItOnlyWhenAskedToStopTheWork(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const host = await fixture.startAsync(30_000, await fixture.writeModulesAsync([new ModuleSourceFixture("clock", RuntimeHostFixture.createWorkPart())]));
      const { connection } = await fixture.handshakeAsync("main", RuntimeBuild.identity);

      connection.sendMessages(new Request("main:1", ShellMethods.runCommand, new CommandRun(QualifiedName.parse("clock.tick"), null).toJson()));
      const began = await EventAndResponseFixture.readAsync(connection);
      const refused = await RuntimeHostFixture.callAsync(connection, "main:2", ShellMethods.stop, new StopRequest(StopPolicy.IfIdle).toJson());
      connection.sendMessages(new Request("main:3", ShellMethods.stop, new StopRequest(StopPolicy.StopWork).toJson()));
      const ended = await EventAndResponseFixture.readAsync(connection);
      await host.waitForStopAsync();

      Assert.areEqual("desktop.work|{\"descriptions\":[\"Ticking\"],\"sequence\":1}|null", `${began.event.name.text}|${JSON.stringify(began.event.payload)}|${JSON.stringify(began.response.payload)}`);
      Assert.areEqual(`${FailureCode.Conflict}|{"descriptions":["Ticking"]}`, `${refused.failure?.code}|${JSON.stringify(refused.failure?.details)}`);
      Assert.areEqual("desktop.work|{\"descriptions\":[],\"sequence\":2}|null", `${ended.event.name.text}|${JSON.stringify(ended.event.payload)}|${JSON.stringify(ended.response.payload)}`);
      Assert.isTrue(existsSync(path.join(fixture.dataDirectory.locateWorkFolder("clock"), "aborted")));
      Assert.isTrue((await readFile(fixture.dataDirectory.runtimeLog, "utf8")).includes("clock: Ticking began\n"));
    });
  }

  @TestMethod
  public keepsTheRuntimeAndItsWorkForAClientThatConnectedFirstWhileTheCliStopStaysUnchanged(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const host = await fixture.startAsync(30_000, await fixture.writeModulesAsync([new ModuleSourceFixture("clock", RuntimeHostFixture.createWorkPart())]));
      const { connection: cli } = await fixture.handshakeAsync("cli", RuntimeBuild.identity);
      const { connection: mainProcess } = await fixture.handshakeAsync("main", RuntimeBuild.identity);

      mainProcess.sendMessages(new Request("main:1", ShellMethods.runCommand, new CommandRun(QualifiedName.parse("clock.tick"), null).toJson()));
      await RuntimeHostFixture.readMessagesAsync(mainProcess, 2);
      const kept = await RuntimeHostFixture.callAsync(mainProcess, "main:2", ShellMethods.stop, new StopRequest(StopPolicy.StopWork, true).toJson());
      const descriptions = [...host.work.descriptions];
      cli.sendMessages(new Request("cli:1", ShellMethods.stop, new StopRequest(StopPolicy.StopWork).toJson()));
      const { responses, events } = await RuntimeHostFixture.readMessagesAsync(cli, 3);
      await host.waitForStopAsync();

      Assert.areEqual("{\"keptFor\":1}", JSON.stringify(kept.payload));
      Assert.areEqual("[\"Ticking\"]", JSON.stringify(descriptions));
      Assert.areEqual("null", JSON.stringify(responses.get("cli:1")?.payload));
      Assert.areEqual("[{\"descriptions\":[\"Ticking\"],\"sequence\":1},{\"descriptions\":[],\"sequence\":2}]", JSON.stringify(events.map(t => t.payload)));
      Assert.isTrue(existsSync(path.join(fixture.dataDirectory.locateWorkFolder("clock"), "aborted")));
    });
  }

  @TestMethod
  public appliesThePolicyToAClientAloneAndKeepsTheRuntimeOnceAnotherConnectsEvenOfTheSameName(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const host = await fixture.startAsync(30_000, await fixture.writeModulesAsync([new ModuleSourceFixture("clock", RuntimeHostFixture.createWorkPart())]));
      const { connection: mainProcess } = await fixture.handshakeAsync("main", RuntimeBuild.identity);

      mainProcess.sendMessages(new Request("main:1", ShellMethods.runCommand, new CommandRun(QualifiedName.parse("clock.tick"), null).toJson()));
      await RuntimeHostFixture.readMessagesAsync(mainProcess, 2);
      const refused = await RuntimeHostFixture.callAsync(mainProcess, "main:2", ShellMethods.stop, new StopRequest(StopPolicy.IfIdle, true).toJson());
      await fixture.handshakeAsync("main", RuntimeBuild.identity);
      const kept = await RuntimeHostFixture.callAsync(mainProcess, "main:3", ShellMethods.stop, new StopRequest(StopPolicy.StopWork, true).toJson());
      const descriptions = [...host.work.descriptions];
      mainProcess.sendMessages(new Request("main:4", ShellMethods.stop, new StopRequest(StopPolicy.StopWork).toJson()));
      const { responses } = await RuntimeHostFixture.readMessagesAsync(mainProcess, 2);
      await host.waitForStopAsync();

      Assert.areEqual(`${FailureCode.Conflict}|{"descriptions":["Ticking"]}`, `${refused.failure?.code}|${JSON.stringify(refused.failure?.details)}`);
      Assert.areEqual("{\"keptFor\":1}", JSON.stringify(kept.payload));
      Assert.areEqual("[\"Ticking\"]", JSON.stringify(descriptions));
      Assert.areEqual("null", JSON.stringify(responses.get("main:4")?.payload));
    });
  }

  @TestMethod
  @TestData(false, false, "null|undefined")
  @TestData(true, false, "{\"keptFor\":1}|undefined")
  @TestData(false, true, "undefined|Conflict")
  public answersAClientThatLeavesOnlyOnceAnotherFinishedConnectingAndLooksForClientsAndWorkThen(connects: boolean, works: boolean, expected: string): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const host = await fixture.startAsync();
      const { connection: leaving } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      const discovery = await fixture.readDiscoveryAsync();
      using arriving = await RawConnectionFixture.connectAsync(Endpoint.parse(discovery.endpoint));
      await RuntimeHostFixture.callAsync(leaving, "main:1", ShellMethods.work, null);

      leaving.sendMessages(new Request("main:2", ShellMethods.stop, new StopRequest(StopPolicy.IfIdle, true, true).toJson()), new Request("main:3", ShellMethods.awake, null));
      const first = await leaving.readResponseAsync();
      const isRunning = await WaitFixture.isPendingAsync(host.waitForStopAsync());
      using work = works ? host.work.begin("Indexing the project") : null;
      if (connects)
        arriving.sendMessages(new Handshake("cli:0", RuntimeBuild.identity, discovery.token, "cli"));
      else
        arriving[Symbol.dispose]();
      const answer = await leaving.readAnswerAsync("main:2");

      Assert.areEqual("main:3|true", `${first.id}|${isRunning}`);
      Assert.areEqual(works, !Object.isNull(work) && !work.signal.aborted);
      Assert.areEqual(expected, `${JSON.stringify(answer.payload)}|${answer.failure?.code}`);
      if (connects || works) {
        Assert.isTrue(await WaitFixture.isPendingAsync(host.waitForStopAsync()));
        host.requestStop("test");
      }
      Assert.areEqual(connects || works ? "test" : "request", await host.waitForStopAsync());
    });
  }

  @TestMethod
  public keepsTheRuntimeForAConnectionThatOpensWhileItWaitsForAnother(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const host = await fixture.startAsync();
      const { connection: leaving } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      const endpoint = Endpoint.parse((await fixture.readDiscoveryAsync()).endpoint);
      using first = await RawConnectionFixture.connectAsync(endpoint);
      await RuntimeHostFixture.callAsync(leaving, "main:1", ShellMethods.work, null);

      leaving.sendMessages(new Request("main:2", ShellMethods.stop, new StopRequest(StopPolicy.IfIdle, true, true).toJson()));
      await RuntimeHostFixture.callAsync(leaving, "main:3", ShellMethods.work, null);
      using second = await RawConnectionFixture.connectAsync(endpoint);
      await RuntimeHostFixture.callAsync(leaving, "main:4", ShellMethods.work, null);
      first[Symbol.dispose]();
      const answer = await leaving.readAnswerAsync("main:2");

      Assert.areEqual("{\"keptFor\":1}|false", `${JSON.stringify(answer.payload)}|${second.isClosed}`);
      Assert.isTrue(await WaitFixture.isPendingAsync(host.waitForStopAsync()));
      host.requestStop("test");
      Assert.areEqual("test", await host.waitForStopAsync());
    });
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public admitsNoClientFromItsDecisionToStopUntilItsEnd(isAsked: boolean): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const host = await fixture.startAsync();
      const { connection: leaving } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      const { connection: quitting } = await fixture.handshakeAsync("cli", RuntimeBuild.identity);
      quitting.sendMessages(new Request("cli:1", ShellMethods.quit, null));
      await UpdateBarrierFixture.readEventAsync(leaving, ShellEvents.quitting);
      const discovery = await fixture.readDiscoveryAsync();
      const greeting = new Handshake("cli:0", RuntimeBuild.identity, discovery.token, "cli");
      using connecting = await RawConnectionFixture.connectAsync(Endpoint.parse(discovery.endpoint));
      await RuntimeHostFixture.callAsync(leaving, "main:1", ShellMethods.work, null);
      const work = host.work.begin("Indexing the project");
      const deciding = host.events.declare(new QualifiedName("notes", "deciding"));
      const decided = Promise.withResolvers<RawConnectionFixture | null>();
      work.signal.addEventListener("abort", () => {
        deciding.publish(null);
        RawConnectionFixture.connectAsync(Endpoint.parse(discovery.endpoint)).then(t => {
          t.sendMessages(greeting);
          decided.resolve(t);
        }, () => decided.resolve(null));
      });

      await yieldTurn();
      if (isAsked)
        leaving.sendMessages(new Request("main:2", ShellMethods.stop, new StopRequest(StopPolicy.StopWork).toJson()));
      else
        host.requestStop("test");
      connecting.sendMessages(greeting);
      using late = await new TestStepFixture().runAsync("the runtime's decision to stop", () => decided.promise);
      await WaitFixture.reachAsync("the end of both connections", () => connecting.isClosed && (Object.isNull(late) || late.isClosed));

      const answers: string[] = [];
      while (connecting.frameCount > 0)
        answers.push(await connecting.readTextAsync());
      Assert.isTrue(answers.length === 0 || (isAsked && answers.some(t => t.includes("notes.deciding"))));
      Assert.areEqual(0, Object.isNull(late) ? 0 : late.frameCount);
      Assert.areEqual(isAsked ? "request" : "test", await host.waitForStopAsync());
    });
  }

  @TestMethod
  @TestData(StopPolicy.IfIdle, true)
  @TestData(StopPolicy.StopWork, true)
  @TestData(StopPolicy.StopWork, false)
  public stopsNothingForARequestCancelledBeforeItActsOnIt(policy: StopPolicy, keepsWhileShared: boolean): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const host = await fixture.startAsync();
      const { connection } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      using work = policy === StopPolicy.StopWork ? host.work.begin("Indexing the project") : null;

      connection.sendMessages(new Request("main:1", ShellMethods.stop, new StopRequest(policy, keepsWhileShared, true).toJson()), new Cancel("main:1"));
      const answer = await connection.readAnswerAsync("main:1");
      const isRunning = await WaitFixture.isPendingAsync(host.waitForStopAsync());
      const isWorking = !Object.isNull(work) && !work.signal.aborted;
      host.requestStop("test");

      Assert.areEqual(FailureCode.Cancelled, answer.failure?.code);
      Assert.isTrue(isRunning);
      Assert.areEqual(policy === StopPolicy.StopWork, isWorking);
      Assert.areEqual("test", await host.waitForStopAsync());
    });
  }
}
