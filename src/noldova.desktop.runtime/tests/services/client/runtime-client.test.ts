/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";
import path from "node:path";

import "@noldova/context.core";
import { ArgumentException, ArgumentOutOfRangeException } from "@noldova/context.exceptions";
import type { JsonValue } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import {
  BuildIdentity,
  Event,
  Failure,
  FailureCode,
  PreShellData,
  Request,
  Response,
  ShellMethods,
  StopPolicy
} from "@noldova/desktop.protocol";
import {
  ClientSettings,
  ConnectionClosedException,
  type ConnectionException,
  ConnectionRefusedException,
  HandshakeClosedException,
  HandshakeIdentityMismatchException,
  HandshakeTimedOutException,
  type IPeerAccountCheck,
  PeerAccountException,
  type RequestContext,
  Refusal,
  RuntimeClient,
  RuntimeUnreachableException
} from "@noldova/desktop.runtime";

import { ClientListenerFixture } from "../../fixtures/client-listener.fixture.js";
import { RawServerFixture } from "../../fixtures/raw-server.fixture.js";
import { RuntimeClientFixture } from "../../fixtures/runtime-client.fixture.js";
import { RuntimeServerFixture } from "../../fixtures/runtime-server.fixture.js";
import { SocketFolderFixture } from "../../fixtures/socket-folder.fixture.js";

@TestClass
export class RuntimeClientTests {
  @TestMethod
  public callsTheRuntimeAndReceivesItsEvents(): Promise<void> {
    return RuntimeClientFixture.runAsync(async (fixture, listener) => {
      fixture.methods.register(RuntimeServerFixture.ECHO, { handleAsync: (context: RequestContext) => Promise.resolve(context.payload) });

      const client = await RuntimeClientFixture.connectAsync(fixture, listener);
      const response = await client.callAsync(RuntimeServerFixture.ECHO, { path: "notes.md" });
      fixture.server.broadcast(new Event(RuntimeServerFixture.ECHO, "changed"));
      await listener.waitForEventsAsync(1);

      Assert.areEqual("main", client.clientName);
      Assert.isTrue(client.isConnected);
      Assert.isNull(client.handover);
      Assert.isNull(client.preShellData);
      Assert.areEqual("main:1", response.id);
      Assert.areEqual("{\"path\":\"notes.md\"}", JSON.stringify(response.payload));
      Assert.areEqual("\"changed\"", JSON.stringify(listener.events[0]?.payload));
      client.close();
      await listener.disconnectedAsync;
      Assert.isFalse(client.isConnected);
      Assert.areEqual(1, listener.disconnections);
      const exception = await Assert.throwsAsync(() => client.callAsync(RuntimeServerFixture.ECHO, null), ConnectionClosedException);
      Assert.areEqual("The connection to the runtime is closed.", exception.message);
      Assert.areEqual(`${FailureCode.Disconnected}|The connection to the runtime is closed.`, `${exception.failure?.code}|${exception.failure?.message}`);
    });
  }

  @TestMethod
  public async connectsThroughALocalSocket(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-cli-");
    await using fixture = new RuntimeServerFixture();
    const socketPath = process.platform === "win32" ? `\\\\.\\pipe\\desktop-client-${path.basename(folder.path)}` : path.join(folder.path, "runtime.sock");
    fixture.endpoint = await fixture.server.listenSocketAsync(socketPath);

    const client = await RuntimeClientFixture.connectAsync(fixture, new ClientListenerFixture());

    Assert.isTrue(client.isConnected);
    Assert.isNull(client.handover);
  }

  @TestMethod
  public sendsNothingToAnAccountItsCheckRefuses(): Promise<void> {
    return RuntimeClientFixture.runRawAsync(() => [RuntimeClientFixture.AUTHENTICATED], async (server, listener) => {
      const refused = new PeerAccountException("Another account.");
      const accounts: IPeerAccountCheck = {
        requireSameAccount: () => {
          throw refused;
        }
      };

      const exception = await Assert.throwsAsync(
        () => RuntimeClient.connectAsync(server.endpoint, "token", RuntimeServerFixture.IDENTITY, "main", listener, RuntimeClientFixture.SETTINGS, accounts), PeerAccountException);
      await server.closedAsync();

      Assert.areEqual(refused, exception);
      Assert.areEqual(0, server.received);
    });
  }

  @TestMethod
  public cancelsACallThroughItsSignal(): Promise<void> {
    return RuntimeClientFixture.runAsync(async (fixture, listener) => {
      const started = Promise.withResolvers<void>();
      fixture.methods.register(RuntimeServerFixture.WAIT, {
        handleAsync: async (context: RequestContext): Promise<JsonValue> => {
          started.resolve();
          await once(context.signal, "abort");
          return null;
        }
      });
      const client = await RuntimeClientFixture.connectAsync(fixture, listener);
      const controller = new AbortController();

      const call = client.callAsync(RuntimeServerFixture.WAIT, null, 5_000, controller.signal);
      await started.promise;
      controller.abort();
      const response = await call;
      const early = await client.callAsync(RuntimeServerFixture.WAIT, null, 5_000, controller.signal);

      Assert.areEqual(FailureCode.Cancelled, response.failure?.code);
      Assert.areEqual("main:2", early.id);
      Assert.areEqual(FailureCode.Cancelled, early.failure?.code);
      Assert.areEqual("The request was cancelled.", early.failure?.message);
    });
  }

  @TestMethod
  public learnsWhichBuildOwnsTheRuntime(): Promise<void> {
    return RuntimeClientFixture.runAsync(async (fixture, listener) => {
      const client = await RuntimeClient.connectAsync(
        RuntimeClientFixture.endpointOf(fixture),
        RuntimeServerFixture.TOKEN,
        RuntimeServerFixture.OTHER_IDENTITY,
        "older",
        listener,
        RuntimeClientFixture.SETTINGS);

      Assert.areEqual("server-build", client.handover?.identity.fingerprint);
      Assert.areEqual(RuntimeServerFixture.EXECUTABLE, client.handover?.executablePath);
      Assert.isNull(client.preShellData);
      Assert.isFalse(client.isRefusedAsMainProcess);
    });
  }

  @TestMethod
  public learnsWhichBuildOwnsTheRuntimeOnceItRefusesItsMainProcess(): Promise<void> {
    return RuntimeClientFixture.runAsync(async (fixture, listener) => {
      fixture.checkMainProcessAsync = () => Promise.resolve(false);

      const client = await RuntimeClientFixture.connectAsync(fixture, listener);
      const unchecked = await RuntimeClient.connectAsync(
        RuntimeClientFixture.endpointOf(fixture),
        RuntimeServerFixture.TOKEN,
        RuntimeServerFixture.IDENTITY,
        "cli",
        listener,
        RuntimeClientFixture.SETTINGS);

      Assert.areEqual("server-build", client.handover?.identity.fingerprint);
      Assert.areEqual(RuntimeServerFixture.EXECUTABLE, client.handover?.executablePath);
      Assert.isTrue(client.isRefusedAsMainProcess);
      Assert.isNull(unchecked.handover);
      Assert.isFalse(unchecked.isRefusedAsMainProcess);
    });
  }

  @TestMethod
  public learnsWhereDataFromBeforeTheShellIs(): Promise<void> {
    return RuntimeClientFixture.runAsync(async (fixture, listener) => {
      fixture.server.refuse(new Refusal(new Failure(FailureCode.PreShellData, "Move it.", new PreShellData("/data").toJson()), ShellMethods.moveAside));

      const client = await RuntimeClientFixture.connectAsync(fixture, listener);

      Assert.areEqual("/data", client.preShellData?.location);
      Assert.isNull(client.handover);
    });
  }

  @TestMethod
  public rejectsAWrongTokenWithTheRuntimesFailure(): Promise<void> {
    return RuntimeClientFixture.runAsync(async (fixture, listener) => {
      const exception = await Assert.throwsAsync(
        () => RuntimeClient.connectAsync(RuntimeClientFixture.endpointOf(fixture), "guess", RuntimeServerFixture.IDENTITY, "main", listener, RuntimeClientFixture.SETTINGS),
        ConnectionRefusedException);

      Assert.areEqual("The capability token is not valid for this runtime.", exception.message);
      Assert.areEqual(FailureCode.Unauthorized, exception.failure?.code);
      Assert.areEqual(0, listener.disconnections);
    });
  }

  @TestMethod
  public rejectsAnUnreachableRuntime(): Promise<void> {
    return RuntimeClientFixture.runAsync(async (fixture, listener) => {
      const endpoint = RuntimeClientFixture.endpointOf(fixture);
      await fixture.server.closeAsync();

      const exception = await Assert.throwsAsync(
        () => RuntimeClient.connectAsync(endpoint, RuntimeServerFixture.TOKEN, RuntimeServerFixture.IDENTITY, "main", listener),
        RuntimeUnreachableException);

      Assert.areEqual(`The runtime at ${endpoint.toString()} cannot be reached.`, exception.message);
      Assert.isNull(exception.failure);
      Assert.isInstanceOf(exception.cause, Error);
    });
  }

  @TestMethod
  public async rejectsALoopbackPortNobodyListensOn(): Promise<void> {
    await using fixture = new RuntimeServerFixture();
    const endpoint = await fixture.server.listenTcpAsync();
    await fixture.server.closeAsync();

    const exception = await Assert.throwsAsync(
      () => RuntimeClient.connectAsync(endpoint, RuntimeServerFixture.TOKEN, RuntimeServerFixture.IDENTITY, "main", new ClientListenerFixture()), RuntimeUnreachableException);

    Assert.areEqual(`The runtime at ${endpoint.toString()} cannot be reached.`, exception.message);
  }

  @TestMethod
  public requiresAClientName(): Promise<void> {
    return RuntimeClientFixture.runAsync(async (fixture, listener) => {
      const exception = await Assert.throwsAsync(
        () => RuntimeClient.connectAsync(RuntimeClientFixture.endpointOf(fixture), RuntimeServerFixture.TOKEN, RuntimeServerFixture.IDENTITY, " ", listener),
        ArgumentException);

      Assert.areEqual("clientName", exception.parameterName);
    });
  }

  @TestMethod
  public takesAClientNameWhoseIdsFitTheProtocolAndRefusesALongerOneBeforeItConnects(): Promise<void> {
    return RuntimeClientFixture.runAsync(async (fixture, listener) => {
      const endpoint = RuntimeClientFixture.endpointOf(fixture);
      const exception = await Assert.throwsAsync(
        () => RuntimeClient.connectAsync(endpoint, RuntimeServerFixture.TOKEN, RuntimeServerFixture.IDENTITY, "n".repeat(240), listener), ArgumentException);
      const connections = fixture.server.sessionCount;
      const client = await RuntimeClient.connectAsync(endpoint, RuntimeServerFixture.TOKEN, RuntimeServerFixture.IDENTITY, "n".repeat(239), listener);

      Assert.areEqual("clientName", exception.parameterName);
      Assert.areEqual("A client name is at most 239 characters, so each of its request ids fits the protocol's 256. (Parameter 'clientName')",
        exception.message);
      Assert.areEqual(0, connections);
      Assert.isTrue(client.isConnected);
      Assert.areEqual(256, new Request(`${"n".repeat(239)}:${Number.MAX_SAFE_INTEGER}`, RuntimeServerFixture.ECHO, null).id.length);
      client.close();
      await listener.disconnectedAsync;
    });
  }

  @TestMethod
  public rejectsAHandshakeThatIsNotAnsweredInTime(): Promise<void> {
    return RuntimeClientTests.assertRefusedAsync(() => [], HandshakeTimedOutException, "The runtime did not answer the handshake in time.", null, RuntimeClientFixture.SHORT_HANDSHAKE);
  }

  @TestMethod
  public rejectsARuntimeThatClosesDuringTheHandshake(): Promise<void> {
    return RuntimeClientTests.assertRefusedAsync(() => null, HandshakeClosedException, "The runtime closed the connection during the handshake.", null);
  }

  @TestMethod
  public rejectsARuntimeOfAnotherIdentity(): Promise<void> {
    const other = new BuildIdentity("1.2.3", BuildIdentity.supportedProtocolVersion, "impostor");
    return RuntimeClientTests.assertRefusedAsync(
      () => [Response.success("main:0", other.toJson()).toText()],
      HandshakeIdentityMismatchException,
      "The runtime answered the handshake with another build's identity.",
      null);
  }

  @TestMethod
  public rejectsFailuresWithoutTheirDetails(): Promise<void> {
    return Promise.all([FailureCode.BuildMismatch, FailureCode.PreShellData, FailureCode.Internal].map(code => RuntimeClientTests.assertRefusedAsync(
      () => [Response.failure("main:0", new Failure(code, "No details.")).toText()],
      ConnectionRefusedException,
      "No details.",
      code))).then(() => undefined);
  }

  @TestMethod
  public rejectsAConnectionLevelFailure(): Promise<void> {
    return Promise.all([
      RuntimeClientTests.assertRefusedAsync(
        () => [Response.failure(null, new Failure(FailureCode.FrameTooLarge, "Too large.")).toText()],
        ConnectionRefusedException,
        "Too large.",
        FailureCode.FrameTooLarge),
      RuntimeClientTests.assertRefusedAsync(
        () => ["{\"kind\":\"Response\",\"id\":null,\"payload\":1}"], HandshakeClosedException, "The runtime closed the connection during the handshake.", null),
      RuntimeClientTests.assertRefusedAsync(() => ["not json"], HandshakeClosedException, "The runtime closed the connection during the handshake.", null)
    ]).then(() => undefined);
  }

  @TestMethod
  public ignoresWhatItDidNotAskForAndDeliversEventsOnlyOnceConnected(): Promise<void> {
    const early = new Event(RuntimeServerFixture.ECHO, "early").toText();
    const late = new Event(RuntimeServerFixture.ECHO, "late").toText();
    return RuntimeClientFixture.runRawAsync(
      (frame, index) => index === 0
        ? [early, RuntimeClientFixture.AUTHENTICATED]
        : [Response.success("someone:1", null).toText(), new Request("runtime:1", RuntimeServerFixture.ECHO, null).toText(), late, Response.success(RawServerFixture.readId(frame), 1).toText()],
      async (server, listener) => {
        const client = await RuntimeClient.connectAsync(server.endpoint, "token", RuntimeServerFixture.IDENTITY, "main", listener, RuntimeClientFixture.SETTINGS);

        const response = await client.callAsync(RuntimeServerFixture.ECHO, null);

        Assert.areEqual("1", JSON.stringify(response.payload));
        Assert.areEqual("[\"late\"]", JSON.stringify(listener.events.map(t => t.payload)));
      });
  }

  @TestMethod
  public deliversAnEventThatArrivesWithTheHandshakeAnswerOnceConnected(): Promise<void> {
    const event = new Event(RuntimeServerFixture.ECHO, "with").toText();
    return RuntimeClientFixture.runRawAsync(
      () => [`${RuntimeClientFixture.AUTHENTICATED}\n${event}`],
      async (server, listener) => {
        await RuntimeClient.connectAsync(server.endpoint, "token", RuntimeServerFixture.IDENTITY, "main", listener, RuntimeClientFixture.SETTINGS);

        Assert.areEqual("[\"with\"]", JSON.stringify(listener.events.map(t => t.payload)));
      });
  }

  @TestMethod
  public disconnectsFromARuntimeThatSendsAnInvalidFrame(): Promise<void> {
    return RuntimeClientFixture.runRawAsync(
      (_frame, index) => index === 0 ? [RuntimeClientFixture.AUTHENTICATED] : ["{\"kind\":"],
      async (server, listener) => {
        const client = await RuntimeClient.connectAsync(server.endpoint, "token", RuntimeServerFixture.IDENTITY, "main", listener, RuntimeClientFixture.SETTINGS);

        const exception = await Assert.throwsAsync(() => client.callAsync(RuntimeServerFixture.ECHO, null), ConnectionClosedException);

        Assert.areEqual(`${FailureCode.Disconnected}|The connection to the runtime is closed.`, `${exception.failure?.code}|${exception.failure?.message}`);
        Assert.areEqual(1, listener.disconnections);
        Assert.areEqual(`${FailureCode.InvalidMessage}|The frame is not a valid message.`, `${listener.failure?.code}|${listener.failure?.message}`);
      });
  }

  @TestMethod
  public disconnectsFromARuntimeThatSendsAFrameOverTheLimitAndSaysWhy(): Promise<void> {
    return RuntimeClientFixture.runRawAsync(
      (_frame, index) => index === 0 ? [RuntimeClientFixture.AUTHENTICATED] : ["x".repeat(2_048)],
      async (server, listener) => {
        const client = await RuntimeClient.connectAsync(server.endpoint, "token", RuntimeServerFixture.IDENTITY, "main", listener, new ClientSettings(RuntimeClientFixture.SETTINGS.handshakeTimeout, RuntimeClientFixture.SETTINGS.callTimeout, RuntimeClientFixture.SETTINGS.answerGrace, 1_024));

        const exception = await Assert.throwsAsync(() => client.callAsync(RuntimeServerFixture.ECHO, null), ConnectionClosedException);

        Assert.areEqual(`${FailureCode.Disconnected}|The connection to the runtime is closed.`, `${exception.failure?.code}|${exception.failure?.message}`);
        Assert.areEqual(1, listener.disconnections);
        Assert.areEqual(`${FailureCode.FrameTooLarge}|A frame exceeds the maximum length of 1024 characters.`, `${listener.failure?.code}|${listener.failure?.message}`);
      });
  }

  @TestMethod
  public answersARequestTooLargeToSendWithAFailureAndLeavesNoCallBehind(): Promise<void> {
    return RuntimeClientFixture.runRawAsync(
      (frame, index) => index === 0 ? [RuntimeClientFixture.AUTHENTICATED] : [Response.success(RawServerFixture.readId(frame), 1).toText()],
      async (server, listener) => {
        const client = await RuntimeClient.connectAsync(server.endpoint, "token", RuntimeServerFixture.IDENTITY, "main", listener, new ClientSettings(RuntimeClientFixture.SETTINGS.handshakeTimeout, RuntimeClientFixture.SETTINGS.callTimeout, RuntimeClientFixture.SETTINGS.answerGrace, 1_024));

        const loop: JsonValue[] = [];
        loop.push(loop);

        const large = await client.callAsync(RuntimeServerFixture.ECHO, "x".repeat(2_048));
        const invalid = Assert.throws(() => client.callAsync(RuntimeServerFixture.ECHO, null, 1.5), ArgumentOutOfRangeException);
        Assert.throws(() => client.callAsync(RuntimeServerFixture.ECHO, loop), TypeError);
        const small = await client.callAsync(RuntimeServerFixture.ECHO, null);
        client.close();
        await listener.disconnectedAsync;
        const closed = Assert.throws(() => client.callAsync(RuntimeServerFixture.ECHO, null, 0), ArgumentOutOfRangeException);

        Assert.areEqual(`main:1|${FailureCode.FrameTooLarge}|A frame exceeds the maximum length of 1024 characters.`, `${large.id}|${large.failure?.code}|${large.failure?.message}`);
        Assert.areEqual("timeoutMilliseconds|timeoutMilliseconds", `${String(invalid.parameterName)}|${String(closed.parameterName)}`);
        Assert.areEqual("main:3|1", `${small.id}|${JSON.stringify(small.payload)}`);
        Assert.areEqual(2, server.frames.length);
        Assert.isNull(listener.failure);
      });
  }

  @TestMethod
  public asksTheRuntimeToStopOrToMoveOldDataAside(): Promise<void> {
    return RuntimeClientFixture.runRawAsync(
      (frame, index) => index === 0 ? [RuntimeClientFixture.AUTHENTICATED] : [Response.success(RawServerFixture.readId(frame), null).toText()],
      async (server, listener) => {
        const client = await RuntimeClient.connectAsync(server.endpoint, "token", RuntimeServerFixture.IDENTITY, "main", listener, RuntimeClientFixture.SETTINGS);

        Assert.isFalse((await client.stopAsync(StopPolicy.StopWork)).hasFailed);
        Assert.isFalse((await client.moveAsideAsync()).hasFailed);

        Assert.areEqual(
          `{"kind":"Handshake","id":"main:0","identity":${JSON.stringify(RuntimeServerFixture.IDENTITY.toJson())},"token":"token","client":"main"}`,
          server.frames[0]);
        Assert.areEqual("{\"kind\":\"Request\",\"id\":\"main:1\",\"method\":\"desktop.stop\",\"payload\":{\"policy\":\"StopWork\"},\"timeoutMilliseconds\":600000}", server.frames[1]);
        Assert.areEqual("{\"kind\":\"Request\",\"id\":\"main:2\",\"method\":\"desktop.moveAside\",\"payload\":null,\"timeoutMilliseconds\":600000}", server.frames[2]);
      });
  }

  @TestMethod
  public sendsTheWindowThePageAndTheWindowsKeyACallIsFor(): Promise<void> {
    return RuntimeClientFixture.runRawAsync(
      (frame, index) => index === 0 ? [RuntimeClientFixture.AUTHENTICATED] : [Response.success(RawServerFixture.readId(frame), null).toText()],
      async (server, listener) => {
        const client = await RuntimeClient.connectAsync(server.endpoint, "token", RuntimeServerFixture.IDENTITY, "main", listener, RuntimeClientFixture.SETTINGS);

        Assert.isFalse((await client.callAsync(ShellMethods.windowClosed, { window: 3 }, 60_000, undefined, 3)).hasFailed);
        Assert.isFalse((await client.callAsync(ShellMethods.windowClosed, { window: 3 }, 60_000, undefined, 3, 2)).hasFailed);
        Assert.throws(() => client.callAsync(ShellMethods.windowClosed, null, 60_000, undefined, 0), ArgumentOutOfRangeException);
        Assert.isFalse((await client.callAsync(ShellMethods.windowClosed, { window: 3 }, 60_000, undefined, 3, 2, "main")).hasFailed);
        Assert.throws(() => client.callAsync(ShellMethods.windowClosed, null, 60_000, undefined, undefined, 2), ArgumentOutOfRangeException);
        Assert.throws(() => client.callAsync(ShellMethods.windowClosed, null, 60_000, undefined, undefined, undefined, "main"), ArgumentOutOfRangeException);

        Assert.areEqual(
          "{\"kind\":\"Request\",\"id\":\"main:1\",\"method\":\"desktop.windowClosed\",\"payload\":{\"window\":3},\"timeoutMilliseconds\":60000,\"window\":3}",
          server.frames[1]);
        Assert.areEqual(
          "{\"kind\":\"Request\",\"id\":\"main:2\",\"method\":\"desktop.windowClosed\",\"payload\":{\"window\":3},\"timeoutMilliseconds\":60000,\"window\":3,\"page\":2}",
          server.frames[2]);
        Assert.areEqual(
          "{\"kind\":\"Request\",\"id\":\"main:4\",\"method\":\"desktop.windowClosed\",\"payload\":{\"window\":3},\"timeoutMilliseconds\":60000,\"window\":3,\"page\":2,\"windowKey\":\"main\"}",
          server.frames[3]);
        Assert.areEqual(4, server.frames.length);
      });
  }

  private static async assertRefusedAsync(
    reply: (frame: string, index: number) => readonly string[] | null,
    exceptionType: new (...arguments_: never[]) => ConnectionException,
    message: string,
    code: FailureCode | null,
    settings: ClientSettings = RuntimeClientFixture.SETTINGS): Promise<void> {
    await RuntimeClientFixture.runRawAsync(reply, async (server, listener) => {
      const exception = await Assert.throwsAsync(
        () => RuntimeClient.connectAsync(server.endpoint, "token", RuntimeServerFixture.IDENTITY, "main", listener, settings),
        exceptionType);

      Assert.areEqual(message, exception.message);
      Assert.areEqual(code, exception.failure?.code ?? null);
      Assert.areEqual(0, listener.disconnections);
    });
  }
}
