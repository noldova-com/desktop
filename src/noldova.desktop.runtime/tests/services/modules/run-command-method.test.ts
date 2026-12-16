/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import type { JsonValue } from "@noldova/context.json";
import { CommandRun, FailureCode, QualifiedName, Request, ShellMethods } from "@noldova/desktop.protocol";
import { RuntimeBuild, RuntimeCommand } from "@noldova/desktop.runtime";

import { MethodFailureException } from "../../../src/exceptions/method-failure.exception.js";
import { RequestContext } from "../../../src/models/request-context.js";
import { RuntimeCommand as OwnRuntimeCommand } from "../../../src/models/runtime-command.js";
import { RunCommandMethod } from "../../../src/services/modules/run-command-method.js";
import { CommandRegistry } from "../../../src/services/registry/command-registry.js";

import { ModuleSourceFixture } from "../../fixtures/module-source.fixture.js";
import { RuntimeHostFixture } from "../../fixtures/runtime-host.fixture.js";

@TestClass
export class RunCommandMethodTests {
  @TestMethod
  public runsAModulesCommandForItsWindowAndRefusesOneThatIsMissingMalformedOrDisabled(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const host = await fixture.startAsync(30_000, await fixture.writeModulesAsync([new ModuleSourceFixture("clock", RuntimeHostFixture.createCommandPart())]));
      const { connection } = await fixture.handshakeAsync("main", RuntimeBuild.identity);

      const ran = await RuntimeHostFixture.callAsync(connection, "main:1", ShellMethods.runCommand, new CommandRun(QualifiedName.parse("clock.tick"), { by: 2 }).toJson());
      connection.sendMessages(new Request("main:6", ShellMethods.runCommand, new CommandRun(QualifiedName.parse("clock.tick"), null).toJson(), undefined, 7, 2, "main"));
      const fromWindow = await connection.readResponseAsync();
      const missing = await RuntimeHostFixture.callAsync(connection, "main:2", ShellMethods.runCommand, new CommandRun(QualifiedName.parse("clock.reset"), null).toJson());
      const invalid = await RuntimeHostFixture.callAsync(connection, "main:3", ShellMethods.runCommand, { name: "clock.tick" });
      connection.sendMessages(new Request("main:4", ShellMethods.runCommand, new CommandRun(QualifiedName.parse("clock.pause"), null).toJson()));
      await connection.readEventAsync();
      await connection.readResponseAsync();
      const refused = await RuntimeHostFixture.callAsync(connection, "main:5", ShellMethods.runCommand, new CommandRun(QualifiedName.parse("clock.tick"), null).toJson());
      host.requestStop("test");
      await host.waitForStopAsync();

      Assert.areEqual("{\"client\":\"main\",\"window\":null,\"windowKey\":null,\"arguments\":{\"by\":2}}", JSON.stringify(ran.payload));
      Assert.areEqual("{\"client\":\"main\",\"window\":7,\"windowKey\":\"main\",\"arguments\":null}", JSON.stringify(fromWindow.payload));
      Assert.areEqual(FailureCode.NotFound, missing.failure?.code);
      Assert.areEqual("The command clock.reset is not registered; its module may not be active.", missing.failure?.message);
      Assert.areEqual(FailureCode.InvalidParams, invalid.failure?.code);
      Assert.areEqual(FailureCode.Unavailable, refused.failure?.code);
      Assert.areEqual("The command clock.tick is not enabled now.", refused.failure?.message);
    });
  }

  @TestMethod
  public answersTheOpenRunsOfAWithdrawnCommandAtOnce(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const host = await fixture.startAsync();
      const signals: AbortSignal[] = [];
      const started = Promise.withResolvers<void>();
      const answering = host.commands.register(new RuntimeCommand("clock.tick", "Tick", null, null, {
        handleAsync: async t => {
          await once(t.signal, "abort");
          return "last";
        }
      }));
      const ignoring = host.commands.register(new RuntimeCommand("clock.pause", "Pause", null, null, {
        handleAsync: t => {
          signals.push(t.signal);
          started.resolve();
          return new Promise(() => undefined);
        }
      }));
      const { connection } = await fixture.handshakeAsync("tester", RuntimeBuild.identity);
      connection.sendMessages(
        new Request("tester:1", ShellMethods.runCommand, new CommandRun(QualifiedName.parse("clock.tick"), null).toJson()),
        new Request("tester:2", ShellMethods.runCommand, new CommandRun(QualifiedName.parse("clock.pause"), null).toJson()));
      await started.promise;

      answering[Symbol.dispose]();
      ignoring[Symbol.dispose]();
      const answered = await connection.readAnswerAsync("tester:1");
      const ended = await connection.readAnswerAsync("tester:2");

      Assert.areEqual("last", answered.payload);
      Assert.areEqual(FailureCode.Unavailable, ended.failure?.code);
      Assert.areEqual("The module clock stopped before it answered this request.", ended.failure?.message);
      Assert.areEqual("true", signals.map(t => t.aborted).join(","));
    });
  }

  @TestMethod
  public answersAReusedIdOnlyWithTheNewRunWhenAWithdrawnCommandEndsLate(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const host = await fixture.startAsync();
      const late = Promise.withResolvers<JsonValue>();
      const current = Promise.withResolvers<JsonValue>();
      const lateStarted = Promise.withResolvers<void>();
      const currentStarted = Promise.withResolvers<void>();
      const run = new CommandRun(QualifiedName.parse("clock.tick"), null).toJson();
      const first = host.commands.register(new RuntimeCommand("clock.tick", "Tick", null, null, {
        handleAsync: () => {
          lateStarted.resolve();
          return late.promise;
        }
      }));
      const { connection } = await fixture.handshakeAsync("tester", RuntimeBuild.identity);
      connection.sendMessages(new Request("tester:1", ShellMethods.runCommand, run));
      await lateStarted.promise;

      first[Symbol.dispose]();
      const ended = await connection.readAnswerAsync("tester:1");
      host.commands.register(new RuntimeCommand("clock.tick", "Tick", null, null, {
        handleAsync: () => {
          currentStarted.resolve();
          return current.promise;
        }
      }));
      connection.sendMessages(new Request("tester:1", ShellMethods.runCommand, run));
      await currentStarted.promise;
      late.resolve("late");
      current.resolve("current");
      const answer = await connection.readAnswerAsync("tester:1");

      Assert.areEqual(FailureCode.Unavailable, ended.failure?.code);
      Assert.areEqual("current", answer.payload);
    });
  }

  @TestMethod
  public endsARunThatIgnoresItsSignalOnceItsCallerCancelsItOrHadCancelledItAlready(): Promise<void> {
    const commands = new CommandRegistry();
    const signals: AbortSignal[] = [];
    commands.register(new OwnRuntimeCommand("clock.tick", "Tick", null, null, {
      handleAsync: t => {
        signals.push(t.signal);
        return new Promise(() => undefined);
      }
    }));
    const caller = new AbortController();
    const cancelled = new AbortController();
    cancelled.abort();
    const method = new RunCommandMethod(commands);
    const payload = new CommandRun(QualifiedName.parse("clock.tick"), null).toJson();
    const run = method.handleAsync(new RequestContext("tester", payload, caller.signal, 1));
    const late = method.handleAsync(new RequestContext("tester", payload, cancelled.signal, 1));

    caller.abort();

    return Promise.all([Assert.throwsAsync(() => run, MethodFailureException), Assert.throwsAsync(() => late, MethodFailureException)]).then(t => {
      Assert.areEqual("Cancelled,Cancelled", t.map(u => u.failure.code).join(","));
      Assert.areEqual("true,true", signals.map(u => u.aborted).join(","));
    });
  }
}
