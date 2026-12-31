/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { lstat } from "node:fs/promises";
import { type Server, type Socket, createServer } from "node:net";
import type { Writable } from "node:stream";
import { inspect } from "node:util";

import "@noldova/context.core";
import { JsonException, type JsonValue } from "@noldova/context.json";
import {
  type BuildIdentity,
  Cancel,
  type Event,
  Failure,
  FailureCode,
  FrameWriter,
  Handshake,
  ProtocolException,
  Request,
  Response,
  type WireMessage
} from "@noldova/desktop.protocol";

import { SessionState } from "../../enums/session-state.js";
import { EndpointUnavailableException } from "../../exceptions/endpoint-unavailable.exception.js";
import { MethodFailureException } from "../../exceptions/method-failure.exception.js";
import type { IPeerAccountCheck } from "../../interfaces/i-peer-account-check.js";
import type { IRuntimePeerCheck } from "../../interfaces/i-runtime-peer-check.js";
import type { ISessionListener } from "../../interfaces/i-session-listener.js";
import type { CapabilityToken } from "../../models/capability-token.js";
import { Endpoint } from "../../models/endpoint.js";
import { RequestContext } from "../../models/request-context.js";
import type { ServerSettings } from "../../models/server-settings.js";
import { Resources } from "../../resources.js";
import { ClientSession } from "../endpoint/client-session.js";
import { PeerAccountCheck } from "../endpoint/peer-account-check.js";
import { FilePresence } from "../files/file-presence.js";
import type { MethodRegistry } from "../registry/method-registry.js";
import { TerminalHostNames } from "./terminal-host-names.js";

export class TerminalHostServer {
  private readonly identity: BuildIdentity;
  private readonly token: CapabilityToken;
  private readonly methods: MethodRegistry;
  private readonly settings: ServerSettings;
  private readonly peers: IRuntimePeerCheck;
  private readonly changed: () => void;
  private readonly accounts: IPeerAccountCheck;
  private readonly diagnostics: Writable;
  private readonly writer: FrameWriter;
  private readonly listener: ISessionListener;
  private readonly sessions: Set<ClientSession> = new Set();
  private readonly runs: Set<string> = new Set();
  private server: Server | null = null;
  private socket: readonly [string, number] | null = null;
  private nextConnection: number = 1;

  public constructor(identity: BuildIdentity, token: CapabilityToken, methods: MethodRegistry, settings: ServerSettings, peers: IRuntimePeerCheck,
    changed: () => void, diagnostics: Writable, accounts: IPeerAccountCheck = PeerAccountCheck.create()) {
    this.identity = identity;
    this.token = token;
    this.methods = methods;
    this.settings = settings;
    this.peers = peers;
    this.changed = changed;
    this.diagnostics = diagnostics;
    this.accounts = accounts;
    this.writer = new FrameWriter(settings.maximumFrameLength);
    this.listener = {
      onMessage: (session, message) => this.handleMessage(session, message),
      onInvalidFrame: (session, error) => this.handleInvalidFrame(session, error),
      onClosed: session => this.handleClosed(session)
    };
  }

  public get clientCount(): number {
    return [...this.sessions].filter(t => t.state === SessionState.Authenticated).length;
  }

  public get runtimeRuns(): number {
    return this.runs.size;
  }

  public get sessionCount(): number {
    return this.sessions.size;
  }

  public async listenTcpAsync(): Promise<Endpoint> {
    const server = this.createListener();
    await TerminalHostServer.listenAsync(server, () => server.listen(0, Resources.loopbackHost));
    const address = server.address();
    if (Object.isNull(address) || Object.isString(address))
      throw new EndpointUnavailableException();
    return Endpoint.tcp(address.port);
  }

  public async listenSocketAsync(socketPath: string): Promise<Endpoint> {
    await TerminalHostNames.clearSocketAsync(socketPath);
    const server = this.createListener();
    await TerminalHostServer.listenAsync(server, () => server.listen(socketPath));
    this.socket = [socketPath, (await lstat(socketPath)).ino];
    return Endpoint.socket(socketPath);
  }

  public send(event: Event, connection: number): boolean {
    const session = [...this.sessions].find(t => t.connection === connection && t.state === SessionState.Authenticated);
    if (Object.isUndefined(session))
      return false;
    try {
      session.write(this.writer.write(event));
      return true;
    }
    catch (error) {
      this.diagnostics.write(Resources.formatEventNotSent(event.name.text, inspect(error)));
      return false;
    }
  }

  public async closeAsync(): Promise<void> {
    const server = this.server;
    if (Object.isNull(server))
      return;
    this.server = null;
    const isOwn = Object.isNull(this.socket) || await TerminalHostServer.isStillAsync(...this.socket);
    const closed = isOwn ? new Promise<void>(resolve => server.close(() => resolve())) : Promise.resolve(server.unref());
    for (const session of this.sessions)
      session.end();
    await closed;
  }

  private static async isStillAsync(file: string, node: number): Promise<boolean> {
    const found = await FilePresence.unlessMissingAsync(lstat(file));
    return Object.isNull(found) || found.isSocket() && found.ino === node;
  }

  private static listenAsync(server: Server, listen: () => void): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      server.once(Resources.errorEvent, reject);
      server.once(Resources.listeningEvent, () => {
        server.off(Resources.errorEvent, reject);
        resolve();
      });
      listen();
    });
  }

  private createListener(): Server {
    const server = createServer(t => this.accept(t));
    this.server = server;
    return server;
  }

  private accept(socket: Socket): void {
    if (Object.isNull(this.server)) {
      socket.destroy();
      return;
    }
    const connection = this.nextConnection++;
    try {
      PeerAccountCheck.require(this.accounts, socket);
    }
    catch (error) {
      socket.destroy();
      this.diagnostics.write(Resources.formatConnectionRefused(connection, String(error)));
      return;
    }
    this.peers.accept(socket);
    const session = new ClientSession(socket, connection, this.settings.maximumFrameLength, this.listener);
    this.sessions.add(session);
    const timer = setTimeout(() => setImmediate(() => {
      if (session.state === SessionState.AwaitingHandshake || session.state === SessionState.Verifying)
        session.close();
    }), this.settings.handshakeTimeout);
    socket.once(Resources.closeEvent, () => clearTimeout(timer));
    this.changed();
  }

  private handleMessage(session: ClientSession, message: WireMessage): void {
    if (session.state === SessionState.AwaitingHandshake)
      this.handleHandshake(session, message);
    else if (session.state !== SessionState.Authenticated)
      this.refuse(session, null, FailureCode.InvalidMessage, Resources.handshakeUnanswered);
    else if (message instanceof Request)
      this.handleRequest(session, message);
    else if (message instanceof Cancel)
      session.cancelRequest(message.id, FailureCode.Cancelled);
    else
      this.answer(session, Response.failure(null, new Failure(FailureCode.InvalidMessage, Resources.unexpectedMessage)));
  }

  private handleHandshake(session: ClientSession, message: WireMessage): void {
    if (!(message instanceof Handshake)) {
      this.refuse(session, null, FailureCode.InvalidMessage, Resources.handshakeRequired);
      return;
    }
    session.enter(SessionState.Verifying, message.client);
    void this.verifyAsync(session, message);
  }

  private async verifyAsync(session: ClientSession, handshake: Handshake): Promise<void> {
    const isRuntime = await this.peers.isRuntimeAsync(session.socket).catch((error: unknown) => {
      this.diagnostics.write(Resources.formatRuntimeCheckFailed(session.connection, inspect(error)));
      return false;
    });
    if (session.state !== SessionState.Verifying)
      return;
    if (!isRuntime) {
      this.diagnostics.write(Resources.formatRuntimeRefused(session.connection));
      this.refuse(session, handshake.id, FailureCode.Unauthorized, Resources.runtimeRefused);
    }
    else if (!this.token.matches(handshake.token))
      this.refuse(session, handshake.id, FailureCode.Unauthorized, Resources.terminalHostUnauthorized);
    else if (!Object.isNull(this.identity.findMismatch(handshake.identity)))
      this.refuse(session, handshake.id, FailureCode.BuildMismatch, Resources.terminalHostBuildMismatch);
    else {
      this.runs.add(handshake.client);
      session.enter(SessionState.Authenticated, handshake.client);
      this.answer(session, Response.success(handshake.id, this.identity.toJson()));
      this.changed();
    }
  }

  private refuse(session: ClientSession, id: string | null, code: FailureCode, message: string): void {
    this.answer(session, Response.failure(id, new Failure(code, message)));
    session.end();
  }

  private handleRequest(session: ClientSession, request: Request): void {
    const handler = this.methods.find(request.method);
    if (Object.isUndefined(handler)) {
      this.answer(session, Response.failure(request.id, new Failure(FailureCode.UnknownMethod, Resources.formatUnknownMethod(request.method.text))));
      return;
    }
    if (session.hasRequest(request.id)) {
      this.answer(session, Response.failure(request.id, new Failure(FailureCode.InvalidMessage, Resources.formatDuplicateRequest(request.id))));
      return;
    }
    const controller = new AbortController();
    const timeout = Math.min(request.timeoutMilliseconds ?? this.settings.defaultRequestTimeout, this.settings.maximumRequestTimeout);
    const timer = setTimeout(() => controller.abort(FailureCode.DeadlineExceeded), timeout);
    let isSettled = false;
    const settle = (response: Response): void => {
      if (isSettled)
        return;
      isSettled = true;
      clearTimeout(timer);
      session.releaseRequest(request.id);
      this.answer(session, response);
    };
    controller.signal.addEventListener(Resources.abortEvent, () => {
      const code = controller.signal.reason === FailureCode.DeadlineExceeded ? FailureCode.DeadlineExceeded : FailureCode.Cancelled;
      settle(Response.failure(request.id, new Failure(code, code === FailureCode.DeadlineExceeded ? Resources.deadlineExceeded : Resources.cancelled)));
    }, { once: true });
    session.trackRequest(request.id, controller);
    const context = new RequestContext(session.client, request.payload, controller.signal, session.connection);
    Promise.try(() => handler.handleAsync(context)).then(
      (result: JsonValue) => settle(Response.success(request.id, result)),
      (error: unknown) => settle(Response.failure(request.id, this.describeFailure(request, error))));
  }

  private describeFailure(request: Request, error: unknown): Failure {
    if (error instanceof MethodFailureException)
      return error.failure;
    if (error instanceof ProtocolException)
      return new Failure(error.code, error.message);
    if (error instanceof JsonException)
      return new Failure(FailureCode.InvalidParams, error.message);
    this.diagnostics.write(Resources.formatRequestFailed(request.method.text, inspect(error)));
    return new Failure(FailureCode.Internal, Resources.terminalHostInternalFailure);
  }

  private answer(session: ClientSession, response: Response): void {
    try {
      session.send(response);
    }
    catch (error) {
      this.diagnostics.write(Resources.formatResponseNotSent(session.connection, inspect(error)));
      session.close();
    }
  }

  private handleInvalidFrame(session: ClientSession, error: unknown): void {
    const failure = error instanceof ProtocolException ? new Failure(error.code, error.message) : new Failure(FailureCode.InvalidMessage, Resources.invalidFrame);
    this.answer(session, Response.failure(null, failure));
    if (failure.code === FailureCode.FrameTooLarge || session.state !== SessionState.Authenticated)
      session.end();
  }

  private handleClosed(session: ClientSession): void {
    this.sessions.delete(session);
    this.changed();
  }
}
