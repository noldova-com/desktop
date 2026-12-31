/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";
import { existsSync } from "node:fs";
import { readFile, rename, writeFile } from "node:fs/promises";
import { connect, createServer, type Socket } from "node:net";
import path from "node:path";

import "@noldova/context.core";
import { JsonException, type JsonValue } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { BuildIdentity, Cancel, Event, Failure, FailureCode, Handshake, ProtocolException, QualifiedName, Request, Response } from "@noldova/desktop.protocol";
import { Endpoint as PublicEndpoint } from "@noldova/desktop.runtime";

import { CapabilityToken } from "../../../src/models/capability-token.js";
import { ClientSettings } from "../../../src/models/client-settings.js";
import { ConnectionRefusedException } from "../../../src/exceptions/connection-refused.exception.js";
import type { Endpoint } from "../../../src/models/endpoint.js";
import { EndpointUnavailableException } from "../../../src/exceptions/endpoint-unavailable.exception.js";
import { MethodFailureException } from "../../../src/exceptions/method-failure.exception.js";
import { MethodRegistry } from "../../../src/services/registry/method-registry.js";
import type { RequestContext } from "../../../src/models/request-context.js";
import { RuntimeBuild } from "../../../src/models/runtime-build.js";
import { RuntimeClient } from "../../../src/services/client/runtime-client.js";
import { ServerSettings } from "../../../src/models/server-settings.js";
import { PeerAccountException } from "../../../src/exceptions/peer-account.exception.js";
import type { IPeerAccountCheck } from "../../../src/interfaces/i-peer-account-check.js";
import type { IRuntimePeerCheck } from "../../../src/interfaces/i-runtime-peer-check.js";
import { TerminalHostServer } from "../../../src/services/terminal-host/terminal-host-server.js";
import { ClientListenerFixture } from "../../fixtures/client-listener.fixture.js";
import { LocalEndpointFixture } from "../../fixtures/local-endpoint.fixture.js";
import { MockedTimersFixture } from "../../fixtures/mocked-timers.fixture.js";
import { RawConnectionFixture } from "../../fixtures/raw-connection.fixture.js";
import { SocketFileFixture } from "../../fixtures/socket-file.fixture.js";
import { SocketFolderFixture } from "../../fixtures/socket-folder.fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";

class PeerCheckFixture implements IRuntimePeerCheck {
  public readonly accepted: Socket[] = [];
  public readonly checked: Socket[] = [];
  public answer: () => Promise<boolean> = () => Promise.resolve(true);

  public accept(socket: Socket): void {
    this.accepted.push(socket);
  }

  public isRuntimeAsync(socket: Socket): Promise<boolean> {
    this.checked.push(socket);
    return this.answer();
  }
}

class HostServerFixture implements AsyncDisposable {
  public readonly token: CapabilityToken = new CapabilityToken("host-token");
  public readonly methods: MethodRegistry = new MethodRegistry();
  public readonly peers: PeerCheckFixture = new PeerCheckFixture();
  public readonly diagnostics: TextOutputFixture = new TextOutputFixture();
  public readonly server: TerminalHostServer;
  public changes: number = 0;
  public endpoint: Endpoint | null = null;
  private folder: SocketFolderFixture | null = null;

  public constructor(settings: ServerSettings = new ServerSettings(), accounts?: IPeerAccountCheck) {
    this.server = new TerminalHostServer(RuntimeBuild.identity, this.token, this.methods, settings, this.peers, () => this.changes++, this.diagnostics, accounts);
  }

  public static async listenAsync(settings?: ServerSettings, accounts?: IPeerAccountCheck): Promise<HostServerFixture> {
    const fixture = new HostServerFixture(settings, accounts);
    fixture.folder = await SocketFolderFixture.createAsync("nol-ths-");
    fixture.endpoint = await LocalEndpointFixture.listenAsync(fixture.server, path.join(fixture.folder.path, "host.sock"));
    return fixture;
  }

  public connectAsync(listener: ClientListenerFixture = new ClientListenerFixture(), token: string = this.token.value,
    identity: BuildIdentity = RuntimeBuild.identity): Promise<RuntimeClient> {
    return RuntimeClient.connectAsync(this.requireEndpoint(), token, identity, "runtime", listener, new ClientSettings());
  }

  public connectBareAsync(): Promise<RawConnectionFixture> {
    return RawConnectionFixture.connectAsync(PublicEndpoint.parse(this.requireEndpoint().toString()));
  }

  public async connectRawAsync(): Promise<RawConnectionFixture> {
    const connection = await this.connectBareAsync();
    connection.sendMessages(new Handshake("runtime:0", RuntimeBuild.identity, this.token.value, "runtime"));
    Assert.isFalse((await connection.readResponseAsync()).hasFailed);
    return connection;
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    await this.server.closeAsync();
    await this.folder?.[Symbol.asyncDispose]();
  }

  private requireEndpoint(): Endpoint {
    if (Object.isNull(this.endpoint))
      throw new Error("The fixture listens before it connects.");
    return this.endpoint;
  }
}

@TestClass
export class TerminalHostServerTests {
  private static readonly ECHO: QualifiedName = new QualifiedName("terminals", "echo");
  private static readonly WAIT: QualifiedName = new QualifiedName("terminals", "wait");
  private static readonly FAIL: QualifiedName = new QualifiedName("terminals", "fail");
  private static readonly REFUSE: QualifiedName = new QualifiedName("terminals", "refuse");
  private static readonly OUTPUT: QualifiedName = new QualifiedName("terminals", "output");
  private static readonly PROTOCOL: QualifiedName = new QualifiedName("terminals", "protocol");
  private static readonly JSON: QualifiedName = new QualifiedName("terminals", "json");

  @TestMethod
  public async admitsTheSamePersonsRuntimeServesItsRequestsAndSendsItEvents(): Promise<void> {
    await using fixture = await HostServerFixture.listenAsync();
    fixture.methods.register(TerminalHostServerTests.ECHO, { handleAsync: (t: RequestContext) => Promise.resolve({ client: t.client, payload: t.payload, connection: t.connection }) });
    const listener = new ClientListenerFixture();
    const client = await fixture.connectAsync(listener);

    const answer = await client.callAsync(TerminalHostServerTests.ECHO, 7);
    const isSent = fixture.server.send(new Event(TerminalHostServerTests.OUTPUT, "text"), 1);
    const isSentElsewhere = fixture.server.send(new Event(TerminalHostServerTests.OUTPUT, "text"), 2);
    await listener.waitForEventsAsync(1);

    Assert.areEqual("{\"client\":\"runtime\",\"payload\":7,\"connection\":1}", JSON.stringify(answer.payload));
    Assert.isTrue(isSent);
    Assert.isFalse(isSentElsewhere);
    Assert.areEqual("\"text\"", JSON.stringify(listener.events[0]?.payload));
    Assert.areEqual(1, fixture.server.clientCount);
    Assert.areEqual(1, fixture.peers.accepted.length);
    Assert.areEqual(1, fixture.peers.checked.length);
    client.close();
    await listener.disconnectedAsync;
    Assert.isTrue(fixture.changes >= 1, `the server reports the admission: ${fixture.changes}`);
  }

  @TestMethod
  public async closesAConnectionWhoseAccountIsRefusedOrCannotBeReadWithoutASessionOrAnAnswer(): Promise<void> {
    const answers = [() => false, () => {
      throw new PeerAccountException("The account could not be read.");
    }];
    await using fixture = await HostServerFixture.listenAsync(undefined, { isSameAccount: () => answers.shift()?.() ?? true });

    for (let connection = 1; connection <= 2; connection++) {
      const refused = await fixture.connectBareAsync();
      await refused.waitForCloseAsync();
      Assert.areEqual(0, refused.frameCount);
    }
    const sessions = fixture.server.sessionCount;
    const accepted = fixture.peers.accepted.length;
    const client = await fixture.connectAsync();
    client.close();

    Assert.areEqual("0,0", [sessions, accepted].join());
    Assert.areEqual("Connection 1 was refused: PeerAccountException: The process at the other end of the connection runs as another account, so the connection was closed.\n"
      + "Connection 2 was refused: PeerAccountException: The account could not be read.\n", fixture.diagnostics.text);
  }

  @TestMethod
  public async refusesAProcessThatIsNotTheSamePersonsRuntimeBeforeItReadsTheToken(): Promise<void> {
    await using fixture = await HostServerFixture.listenAsync();
    fixture.peers.answer = () => Promise.resolve(false);

    const exception = await Assert.throwsAsync(() => fixture.connectAsync(undefined, "wrong-token"), ConnectionRefusedException);

    Assert.areEqual(FailureCode.Unauthorized, exception.failure?.code);
    Assert.areEqual("Only the runtime of the same person and app may connect to the terminal host.", exception.message);
    Assert.areEqual("Connection 1 to the terminal host is not from the same person's runtime of this app, so it was refused.\n", fixture.diagnostics.text);
  }

  @TestMethod
  public async refusesAProcessItCannotCheck(): Promise<void> {
    await using fixture = await HostServerFixture.listenAsync();
    fixture.peers.answer = () => Promise.reject(new Error("The peer could not be read."));

    const exception = await Assert.throwsAsync(() => fixture.connectAsync(), ConnectionRefusedException);

    Assert.areEqual(FailureCode.Unauthorized, exception.failure?.code);
    Assert.isTrue(fixture.diagnostics.text.startsWith("The terminal host could not check connection 1's process, so it was refused: Error: The peer could not be read."),
      fixture.diagnostics.text);
  }

  @TestMethod
  public async refusesTheRuntimeWithAnotherTokenOrOfAnotherBuild(): Promise<void> {
    await using fixture = await HostServerFixture.listenAsync();
    const other = new BuildIdentity("9.9.9", BuildIdentity.supportedProtocolVersion, "other-build");

    const token = await Assert.throwsAsync(() => fixture.connectAsync(undefined, "wrong-token"), ConnectionRefusedException);
    const build = await Assert.throwsAsync(() => fixture.connectAsync(undefined, undefined, other), ConnectionRefusedException);

    Assert.areEqual("The capability token is not valid for this terminal host.", token.message);
    Assert.areEqual(FailureCode.Unauthorized, token.failure?.code);
    Assert.areEqual("The terminal host belongs to another build of the app.", build.message);
    Assert.areEqual(FailureCode.BuildMismatch, build.failure?.code);
    Assert.areEqual(0, fixture.server.clientCount);
  }

  @TestMethod
  public async answersUnknownMethodsFailuresDuplicatesCancellationsAndDeadlines(): Promise<void> {
    await using fixture = await HostServerFixture.listenAsync();
    fixture.methods.register(TerminalHostServerTests.WAIT, {
      handleAsync: (t: RequestContext) => new Promise<JsonValue>(resolve => t.signal.addEventListener("abort", () => resolve(null), { once: true }))
    });
    fixture.methods.register(TerminalHostServerTests.FAIL, { handleAsync: () => Promise.reject(new Error("The terminal broke.")) });
    fixture.methods.register(TerminalHostServerTests.REFUSE, {
      handleAsync: () => Promise.reject(new MethodFailureException(new Failure(FailureCode.NotFound, "No such terminal.")))
    });
    fixture.methods.register(TerminalHostServerTests.PROTOCOL, { handleAsync: () => Promise.reject(new ProtocolException(1024)) });
    fixture.methods.register(TerminalHostServerTests.JSON, { handleAsync: () => Promise.reject(new JsonException("The key must be a string.", "$.key")) });
    using connection = await fixture.connectRawAsync();

    connection.sendMessages(new Request("runtime:6", TerminalHostServerTests.PROTOCOL, null));
    const tooLarge = await connection.readResponseAsync();
    connection.sendMessages(new Request("runtime:7", TerminalHostServerTests.JSON, null));
    const invalid = await connection.readResponseAsync();
    connection.sendMessages(new Request("runtime:1", new QualifiedName("terminals", "absent"), null));
    const unknown = await connection.readResponseAsync();
    connection.sendMessages(new Request("runtime:2", TerminalHostServerTests.FAIL, null));
    const failed = await connection.readResponseAsync();
    connection.sendMessages(new Request("runtime:3", TerminalHostServerTests.REFUSE, null));
    const refused = await connection.readResponseAsync();
    connection.sendMessages(new Request("runtime:4", TerminalHostServerTests.WAIT, null), new Request("runtime:4", TerminalHostServerTests.WAIT, null));
    const duplicate = await connection.readResponseAsync();
    connection.sendMessages(new Cancel("runtime:4"));
    const cancelled = await connection.readResponseAsync();
    connection.sendMessages(new Request("runtime:5", TerminalHostServerTests.WAIT, null, 1));
    const late = await connection.readResponseAsync();

    Assert.areEqual(FailureCode.UnknownMethod, unknown.failure?.code);
    Assert.areEqual("The terminal host failed to handle the request.", failed.failure?.message);
    Assert.isTrue(fixture.diagnostics.text.startsWith("The runtime failed to handle a terminals.fail request: Error: The terminal broke."), fixture.diagnostics.text);
    Assert.areEqual("No such terminal.", refused.failure?.message);
    Assert.areEqual(FailureCode.InvalidMessage, duplicate.failure?.code);
    Assert.areEqual("runtime:4", duplicate.id);
    Assert.areEqual(FailureCode.Cancelled, cancelled.failure?.code);
    Assert.areEqual(FailureCode.DeadlineExceeded, late.failure?.code);
    Assert.areEqual(`${FailureCode.FrameTooLarge}|A frame exceeds the maximum length of 1024 characters.`, `${tooLarge.failure?.code}|${tooLarge.failure?.message}`);
    Assert.areEqual(FailureCode.InvalidParams, invalid.failure?.code);
  }

  @TestMethod
  public async refusesAnythingButAHandshakeFirstAndEndsTheConnection(): Promise<void> {
    await using fixture = await HostServerFixture.listenAsync();
    using request = await fixture.connectBareAsync();
    using garbage = await fixture.connectBareAsync();

    request.sendMessages(new Request("runtime:1", TerminalHostServerTests.ECHO, null));
    garbage.send("not json\n");
    const required = await request.readResponseAsync();
    const invalid = await garbage.readResponseAsync();
    await request.waitForCloseAsync();
    await garbage.waitForCloseAsync();

    Assert.areEqual("A connection must begin with a handshake.", required.failure?.message);
    Assert.areEqual(FailureCode.InvalidMessage, invalid.failure?.code);
    Assert.areEqual(0, fixture.peers.checked.length);
  }

  @TestMethod
  public async refusesAMessageWhileItChecksTheHandshake(): Promise<void> {
    await using fixture = await HostServerFixture.listenAsync();
    const checked = Promise.withResolvers<boolean>();
    fixture.peers.answer = () => checked.promise;
    using connection = await fixture.connectBareAsync();

    connection.sendMessages(new Handshake("runtime:0", RuntimeBuild.identity, fixture.token.value, "runtime"), new Request("runtime:1", TerminalHostServerTests.ECHO, null));
    const early = await connection.readResponseAsync();
    await connection.waitForCloseAsync();
    checked.resolve(true);

    Assert.areEqual("The handshake has not been answered yet.", early.failure?.message);
    Assert.areEqual(0, fixture.server.clientCount);
  }

  @TestMethod
  public async keepsAnAdmittedConnectionOpenAfterAnInvalidFrameOrAnUnexpectedMessage(): Promise<void> {
    await using fixture = await HostServerFixture.listenAsync();
    fixture.methods.register(TerminalHostServerTests.ECHO, { handleAsync: (t: RequestContext) => Promise.resolve(t.payload) });
    using connection = await fixture.connectRawAsync();

    connection.send("not json\n");
    const invalid = await connection.readResponseAsync();
    connection.sendMessages(Response.success("runtime:9", null));
    const unexpected = await connection.readResponseAsync();
    connection.sendMessages(new Request("runtime:1", TerminalHostServerTests.ECHO, 3));
    const echoed = await connection.readResponseAsync();

    Assert.areEqual(FailureCode.InvalidMessage, invalid.failure?.code);
    Assert.areEqual("Only requests and cancellations may follow the handshake.", unexpected.failure?.message);
    Assert.areEqual(3, echoed.payload);
  }

  @TestMethod
  public async closesAConnectionThatSendsNoHandshakeInTime(): Promise<void> {
    await using fixture = await HostServerFixture.listenAsync(new ServerSettings(undefined, 20));
    using connection = await fixture.connectBareAsync();

    await connection.waitForCloseAsync();

    Assert.areEqual(0, fixture.server.clientCount);
  }

  @TestMethod
  public async closesAConnectionStillBeingCheckedAtTheHandshakeTimeAndKeepsAnAdmittedOne(): Promise<void> {
    await using fixture = await HostServerFixture.listenAsync(new ServerSettings(undefined, 500));
    fixture.methods.register(TerminalHostServerTests.ECHO, { handleAsync: (t: RequestContext) => Promise.resolve(t.payload) });
    using timers = new MockedTimersFixture();
    using admitted = await fixture.connectRawAsync();
    const asked = Promise.withResolvers<void>();
    fixture.peers.answer = () => {
      asked.resolve();
      return Promise.withResolvers<boolean>().promise;
    };
    using checking = await fixture.connectBareAsync();
    checking.sendMessages(new Handshake("runtime:0", RuntimeBuild.identity, fixture.token.value, "runtime"));
    using silent = await fixture.connectBareAsync();

    await asked.promise;
    const sessionsWhileChecking = fixture.server.sessionCount;
    const clientsWhileChecking = fixture.server.clientCount;
    await timers.tickUntilAsync(Promise.all([checking.waitForCloseAsync(), silent.waitForCloseAsync()]), 500);
    admitted.sendMessages(new Request("runtime:1", TerminalHostServerTests.ECHO, 7));
    const answer = await admitted.readResponseAsync();

    Assert.isTrue(sessionsWhileChecking >= 2, String(sessionsWhileChecking));
    Assert.areEqual(1, clientsWhileChecking);
    Assert.areEqual("7", JSON.stringify(answer.payload));
    Assert.areEqual(1, fixture.server.clientCount);
  }

  @TestMethod
  public async closesAConnectionItCannotAnswerAndReportsAnEventItCannotSend(): Promise<void> {
    await using fixture = await HostServerFixture.listenAsync(new ServerSettings(512));
    fixture.methods.register(TerminalHostServerTests.ECHO, { handleAsync: () => Promise.resolve("x".repeat(1_024)) });
    using connection = await fixture.connectRawAsync();

    const isSent = fixture.server.send(new Event(TerminalHostServerTests.OUTPUT, "y".repeat(1_024)), 1);
    connection.sendMessages(new Request("runtime:1", TerminalHostServerTests.ECHO, null));
    await connection.waitForCloseAsync();

    Assert.isFalse(isSent);
    Assert.isTrue(fixture.diagnostics.text.includes("The runtime sent the event terminals.output to no client:"), fixture.diagnostics.text);
    Assert.isTrue(fixture.diagnostics.text.includes("The terminal host could not answer connection 1, so it was closed:"), fixture.diagnostics.text);
  }

  @TestMethod
  public async refusesAFrameLongerThanItsLimitFromAnAdmittedRuntime(): Promise<void> {
    await using fixture = await HostServerFixture.listenAsync(new ServerSettings(512));
    using connection = await fixture.connectRawAsync();

    connection.send(`${"z".repeat(1_024)}\n`);
    const tooLarge = await connection.readResponseAsync();
    await connection.waitForCloseAsync();

    Assert.areEqual(FailureCode.FrameTooLarge, tooLarge.failure?.code);
  }

  @TestMethod
  public async listensOnALocalSocketAndClosesWithoutListening(): Promise<void> {
    await using _sockets = new SocketFileFixture();
    await using folder = await SocketFolderFixture.createAsync("nol-host-");
    const socketPath = path.join(folder.path, "terminal-host.sock");
    await using fixture = new HostServerFixture();
    await using idle = new HostServerFixture();
    fixture.methods.register(TerminalHostServerTests.ECHO, { handleAsync: (t: RequestContext) => Promise.resolve(t.payload) });

    fixture.endpoint = await fixture.server.listenSocketAsync(socketPath);
    const client = await fixture.connectAsync();
    const answer = await client.callAsync(TerminalHostServerTests.ECHO, 5);
    client.close();
    await fixture.server.closeAsync();
    await idle.server.closeAsync();

    Assert.areEqual(5, answer.payload);
    Assert.areEqual(socketPath, fixture.endpoint.path);
    Assert.isFalse(existsSync(socketPath));
  }

  @TestMethod
  public async leavesAFileThatTookItsSocketsPlaceWhenItCloses(): Promise<void> {
    await using sockets = new SocketFileFixture();
    await using folder = await SocketFolderFixture.createAsync("nol-host-");
    const socketPath = path.join(folder.path, "terminal-host.sock");
    await using fixture = new HostServerFixture();
    await fixture.server.listenSocketAsync(socketPath);
    await rename(socketPath, path.join(folder.path, "aside"));
    await writeFile(socketPath, "mine");

    await fixture.server.closeAsync();
    const late = connect(path.join(folder.path, "aside"));
    await once(late, "close");
    const kept = await readFile(socketPath, "utf8");
    await sockets.closeAsync();

    Assert.areEqual("mine", kept);
    Assert.areEqual(0, sockets.listeningCount);
    Assert.isTrue(process.platform !== "win32" || existsSync(socketPath));
  }

  @TestMethod
  public async refusesASocketAnotherServerAnswersOnAndLeavesIt(): Promise<void> {
    await using _sockets = new SocketFileFixture();
    await using folder = await SocketFolderFixture.createAsync("nol-host-");
    const socketPath = path.join(folder.path, "terminal-host.sock");
    const other = createServer(t => t.destroy());
    await new Promise<void>(resolve => other.listen(socketPath, resolve));
    try {
      await using fixture = new HostServerFixture();

      await Assert.throwsAsync(() => fixture.server.listenSocketAsync(socketPath), EndpointUnavailableException);
      const probe = connect(socketPath);
      await once(probe, "connect");
      probe.destroy();
    }
    finally {
      await new Promise<void>(resolve => other.close(() => resolve()));
    }
  }

  @TestMethod
  public async failsToListenWhenClosedWhileStarting(): Promise<void> {
    await using fixture = new HostServerFixture();
    const listening = fixture.server.listenTcpAsync();
    const closed = new Promise<void>(resolve => process.nextTick(() => process.nextTick(() => void fixture.server.closeAsync().then(resolve))));

    await Assert.throwsAsync(() => listening, EndpointUnavailableException);
    await closed;
  }
}
