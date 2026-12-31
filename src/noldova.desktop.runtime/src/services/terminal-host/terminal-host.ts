/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";
import { access, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Writable } from "node:stream";

import "@noldova/context.core";
import type { BuildIdentity } from "@noldova/desktop.protocol";

import { DataDirectoryOwnedException } from "../../exceptions/data-directory-owned.exception.js";
import { EndpointUnavailableException } from "../../exceptions/endpoint-unavailable.exception.js";
import type { IIdleParticipant } from "../../interfaces/i-idle-participant.js";
import type { IRuntimePeerCheck } from "../../interfaces/i-runtime-peer-check.js";
import { AppImageSource } from "../../models/app-image-source.js";
import { CapabilityToken } from "../../models/capability-token.js";
import { HeldTerminalHost } from "../../models/held-terminal-host.js";
import { HeldTerminalMethods } from "../../models/held-terminal-methods.js";
import type { Endpoint } from "../../models/endpoint.js";
import { RuntimeBuild } from "../../models/runtime-build.js";
import { RuntimeDiscovery } from "../../models/runtime-discovery.js";
import { ProcessSettings } from "../../models/process-settings.js";
import type { TerminalHostOptions } from "../../models/terminal-host-options.js";
import { Resources } from "../../resources.js";
import { DataDirectory } from "../data-directory/data-directory.js";
import { FilePresence } from "../files/file-presence.js";
import { FileRenamer } from "../files/file-renamer.js";
import { IdleMonitor } from "../lifetime/idle-monitor.js";
import { OwnershipLock } from "../ownership/ownership-lock.js";
import { MethodRegistry } from "../registry/method-registry.js";
import { HeldTerminalEnder } from "./held-terminal-ender.js";
import { HeldTerminals } from "./held-terminals.js";
import { LibraryCopies } from "./library-copies.js";
import { TerminalHostServer } from "./terminal-host-server.js";

export class TerminalHost implements IIdleParticipant {
  private readonly options: TerminalHostOptions;
  private readonly platform: string;
  private readonly server: TerminalHostServer;
  private readonly token: CapabilityToken = CapabilityToken.generate();
  private readonly id: string = randomUUID();
  private readonly idle: IdleMonitor;
  private readonly copies: LibraryCopies;
  private readonly terminals: HeldTerminals;
  private readonly stopped: PromiseWithResolvers<void> = Promise.withResolvers<void>();
  private owner: OwnershipLock | null = null;
  private discovery: RuntimeDiscovery | null = null;
  private isStopping: boolean = false;

  public readonly identity: BuildIdentity;
  public readonly methods: MethodRegistry = new MethodRegistry();

  private constructor(options: TerminalHostOptions, platform: string, peers: IRuntimePeerCheck, diagnostics: Writable, identity: BuildIdentity, ender: HeldTerminalEnder) {
    this.options = options;
    this.platform = platform;
    this.identity = identity;
    this.server = new TerminalHostServer(identity, this.token, this.methods, options.serverSettings, peers, () => this.idle.check(), diagnostics);
    this.idle = new IdleMonitor(options.idleGraceMilliseconds, this);
    this.copies = new LibraryCopies(options.libraryFolder, diagnostics);
    this.terminals = new HeldTerminals(this.copies, platform, (t, u) => this.server.send(t, u), () => this.idle.check(), ender);
    this.terminals.register(this.methods);
    this.methods.register(HeldTerminalMethods.host, { handleAsync: () => Promise.resolve(new HeldTerminalHost(this.id, this.server.runtimeRuns).toJson()) });
    this.methods.register(HeldTerminalMethods.end, { handleAsync: async () => await this.endAsync() });
  }

  public get isIdle(): boolean {
    return !this.isStopping && this.server.sessionCount === 0 && this.terminals.count === 0;
  }

  public get discoveryFile(): string {
    return this.options.discoveryFile;
  }

  public static async startAsync(options: TerminalHostOptions, platform: string, peers: IRuntimePeerCheck, diagnostics: Writable,
    identity: BuildIdentity = RuntimeBuild.identity,
    ender: HeldTerminalEnder = HeldTerminalEnder.create(platform, new ProcessSettings(), diagnostics)): Promise<TerminalHost> {
    const host = new TerminalHost(options, platform, peers, diagnostics, identity, ender);
    try {
      await access(options.dataDirectory.discoveryFolder);
      host.owner = OwnershipLock.acquire(new DataDirectory(path.dirname(options.libraryFolder)));
      const endpoint = await host.listenAsync();
      await host.copies.clearAsync();
      await host.publishAsync(endpoint);
    }
    catch (error) {
      await host.stopAsync();
      throw error instanceof DataDirectoryOwnedException ? new EndpointUnavailableException() : error;
    }
    host.idle.check();
    return host;
  }

  public handleIdle(): void {
    this.requestStop();
  }

  public requestStop(): void {
    if (this.isStopping)
      return;
    this.isStopping = true;
    this.idle[Symbol.dispose]();
    void this.terminals.endAllAsync().then(() => this.stopAsync()).finally(() => this.stopped.resolve());
  }

  public waitForStopAsync(): Promise<void> {
    return this.stopped.promise;
  }

  private async endAsync(): Promise<null> {
    await this.terminals.endAllAsync();
    setImmediate(() => this.requestStop());
    return null;
  }

  private listenAsync(): Promise<Endpoint> {
    return this.platform === Resources.windowsPlatform
      ? this.server.listenTcpAsync()
      : this.server.listenSocketAsync(this.options.socket);
  }

  private async publishAsync(endpoint: Endpoint): Promise<void> {
    const discovery = new RuntimeDiscovery(
      endpoint.toString(),
      this.token.value,
      process.pid,
      AppImageSource.locateProgram(process.env, process.execPath),
      this.identity.productVersion,
      this.identity.protocolVersion,
      this.identity.fingerprint);
    const file = this.discoveryFile;
    const temporary = path.join(path.dirname(file), Resources.formatTemporaryName(path.basename(file), randomUUID()));
    await writeFile(temporary, TerminalHost.format(discovery), {
      encoding: Resources.utf8Encoding,
      flag: Resources.exclusiveWriteFlag,
      mode: Resources.privateFileMode
    });
    try {
      await new FileRenamer().renameAsync(temporary, file);
    }
    catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }
    this.discovery = discovery;
  }

  private async stopAsync(): Promise<void> {
    try {
      const discovery = this.discovery;
      if (!Object.isNull(discovery)
        && await FilePresence.unlessMissingAsync(readFile(this.discoveryFile, Resources.utf8Encoding)) === TerminalHost.format(discovery))
        await rm(this.discoveryFile, { force: true });
    }
    finally {
      try {
        await this.server.closeAsync();
      }
      finally {
        this.owner?.release();
      }
    }
  }

  private static format(discovery: RuntimeDiscovery): string {
    return `${JSON.stringify(discovery.toJson())}${Resources.lineSeparator}`;
  }
}
