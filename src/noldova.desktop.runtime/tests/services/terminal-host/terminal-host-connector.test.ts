/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, rename, stat, writeFile } from "node:fs/promises";
import { type Server, createServer } from "node:net";
import path from "node:path";
import { PassThrough } from "node:stream";
import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { BuildIdentity } from "@noldova/desktop.protocol";

import { TerminalHostUnreachableException } from "../../../src/exceptions/terminal-host-unreachable.exception.js";
import { TerminalHostUnreachedException } from "../../../src/exceptions/terminal-host-unreached.exception.js";
import { ClientSettings } from "../../../src/models/client-settings.js";
import { ConnectionRefusedException } from "../../../src/exceptions/connection-refused.exception.js";
import { DiscoveryUnreadableException } from "../../../src/exceptions/discovery-unreadable.exception.js";
import { EndpointRefusedException } from "../../../src/exceptions/endpoint-refused.exception.js";
import { HandshakeClosedException } from "../../../src/exceptions/handshake-closed.exception.js";
import { PeerAccountException } from "../../../src/exceptions/peer-account.exception.js";
import { RuntimeUnreachableException } from "../../../src/exceptions/runtime-unreachable.exception.js";
import { PeerAccountCheck } from "../../../src/services/endpoint/peer-account-check.js";
import { OwnEndpoint } from "../../../src/services/client/own-endpoint.js";
import { DataDirectory } from "../../../src/services/data-directory/data-directory.js";
import type { IProcessStarter } from "../../../src/interfaces/i-process-starter.js";
import { HeldTerminalName } from "../../../src/models/held-terminal-name.js";
import { HeldTerminalStart } from "../../../src/models/held-terminal-start.js";
import { RuntimeBuild } from "../../../src/models/runtime-build.js";
import { RuntimeDiscovery } from "../../../src/models/runtime-discovery.js";
import type { IRuntimePeerCheck } from "../../../src/interfaces/i-runtime-peer-check.js";
import { TerminalHostOptions } from "../../../src/models/terminal-host-options.js";
import { DiscoveryReader } from "../../../src/services/discovery/discovery.reader.js";
import { OwnershipLock } from "../../../src/services/ownership/ownership-lock.js";
import { Installation } from "../../../src/services/installation/installation.js";
import { HeldTerminalLink } from "../../../src/services/terminal-host/held-terminal-link.js";
import { TerminalHost } from "../../../src/services/terminal-host/terminal-host.js";
import { TerminalHostConnector } from "../../../src/services/terminal-host/terminal-host-connector.js";
import { TerminalHostEntry } from "../../../src/services/terminal-host/terminal-host-entry.js";
import { AnsweringPeerCheckFixture } from "../../fixtures/answering-peer-check.fixture.js";
import { CapturingConnector } from "../../fixtures/capturing-connector.fixture.js";
import { ClientListenerFixture } from "../../fixtures/client-listener.fixture.js";
import { HeldTerminalEnderFixture } from "../../fixtures/held-terminal-ender.fixture.js";
import { HeldTerminalLinkFixture } from "../../fixtures/held-terminal-link.fixture.js";
import { LocalEndpointFixture } from "../../fixtures/local-endpoint.fixture.js";
import { OutputCollectorFixture } from "../../fixtures/output-collector.fixture.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";
import { SocketFolderFixture } from "../../fixtures/socket-folder.fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";

class RecordedStart {
  public readonly executable: string;
  public readonly launchArguments: readonly string[];
  public readonly errorFile: string;

  public constructor(executable: string, launchArguments: readonly string[], errorFile: string) {
    this.executable = executable;
    this.launchArguments = launchArguments;
    this.errorFile = errorFile;
  }
}

class ClosingListenerFixture implements AsyncDisposable {
  private readonly server: Server;

  public readonly endpoint: string;

  public constructor(server: Server, endpoint: string) {
    this.server = server;
    this.endpoint = endpoint;
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    await new Promise<void>(resolve => this.server.close(() => resolve()));
  }
}

class InProcessStarter implements IProcessStarter {
  public readonly starts: RecordedStart[] = [];
  public readonly hosts: TerminalHost[] = [];
  public peers: IRuntimePeerCheck = new AnsweringPeerCheckFixture(true);
  public isPublishing: boolean = true;
  public platform: string = process.platform;

  public async startAsync(executable: string, launchArguments: readonly string[], _environment: NodeJS.ProcessEnv, errorFile: string): Promise<number> {
    this.starts.push(new RecordedStart(executable, launchArguments, errorFile));
    if (this.isPublishing)
      this.hosts.push(await TerminalHost.startAsync(TerminalHostOptions.parse(launchArguments.slice(1)), this.platform, this.peers, new TextOutputFixture(),
        RuntimeBuild.identity, HeldTerminalEnderFixture.create()));
    return process.pid;
  }

  public async stopAsync(): Promise<void> {
    for (const host of this.hosts) {
      host.requestStop();
      await host.waitForStopAsync();
    }
  }
}

@TestClass
export class TerminalHostConnectorTests {
  @TestMethod
  public async startsAHostWhenNoneRunsAndReachesTheRunningOneLater(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-thc-");
    const dataDirectory = await TerminalHostConnectorTests.createDataDirectoryAsync(folder.path);
    const starter = new InProcessStarter();
    const connector = new TerminalHostConnector(dataDirectory, "win32", {}, starter, RuntimeBuild.identity, new ClientSettings(), () => undefined);
    try {
      const first = await connector.connectAsync(new ClientListenerFixture());
      const second = await connector.connectAsync(new ClientListenerFixture());
      first.close();
      second.close();

      Assert.areEqual(1, starter.starts.length);
      Assert.areEqual(process.execPath, starter.starts[0]?.executable);
      Assert.areEqual(JSON.stringify([TerminalHostEntry.entryPath, "--data-dir", dataDirectory.root, "--idle-grace", "30000"]), JSON.stringify(starter.starts[0]?.launchArguments));
      Assert.areEqual(dataDirectory.terminalHostLog, starter.starts[0]?.errorFile);
      Assert.isTrue(first.clientName.startsWith("runtime-"), first.clientName);
      Assert.areEqual(first.clientName, second.clientName);
    }
    finally {
      await starter.stopAsync();
    }
  }

  @TestMethod
  public async countsEachRunOfTheRuntimeOnceBeforeItCanAskAnythingAndGivesTheHostsId(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-thc-");
    const dataDirectory = await TerminalHostConnectorTests.createDataDirectoryAsync(folder.path);
    const starter = new InProcessStarter();
    const createRun = (): CapturingConnector => new CapturingConnector(TerminalHostConnectorTests.create(dataDirectory, starter, 1_000));
    const link = (run: CapturingConnector): HeldTerminalLink => new HeldTerminalLink(run, new PassThrough());
    let id: string | undefined;
    const read = async (from: HeldTerminalLink): Promise<string> => {
      const host = await from.readHostAsync();
      return Object.isNull(host) ? "none" : `${host.id === id} ${host.runtimeRuns}`;
    };
    try {
      const run = createRun();
      const first = link(run);
      const before = await read(first);
      (await run.connectAsync(new ClientListenerFixture())).close();
      id = (await first.readHostAsync())?.id;
      const atFirst = await read(first);
      await first.closeAsync();
      const again = await read(first);
      const crashing = createRun();
      const second = link(crashing);
      await second.listAsync("notes");
      crashing.latest?.close();
      const third = link(createRun());
      const afterCrash = await read(third);
      const firstLate = await read(first);
      for (const open of [first, second, third])
        await open.closeAsync();
      await starter.stopAsync();
      const next = link(createRun());
      (await createRun().connectAsync(new ClientListenerFixture())).close();
      const atNextHost = await read(next);
      await next.closeAsync();

      Assert.areEqual("none", before);
      Assert.areEqual("true 1|true 1|true 3|true 3|false 2", [atFirst, again, afterCrash, firstLate, atNextHost].join("|"));
    }
    finally {
      await starter.stopAsync();
    }
  }

  @TestMethod
  public async readsThePublishedHostsProcessIdAndNoneWhenNoHostIsPublished(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-thc-");
    const dataDirectory = await TerminalHostConnectorTests.createDataDirectoryAsync(folder.path);
    const connector = TerminalHostConnectorTests.create(dataDirectory, new InProcessStarter(), 1_000);

    const before = await connector.readProcessIdAsync();
    await TerminalHostConnectorTests.publishAsync(dataDirectory, LocalEndpointFixture.unanswered(dataDirectory.terminalHostSocket), 4343);
    const after = await connector.readProcessIdAsync();

    Assert.isNull(before);
    Assert.areEqual(4343, after);
  }

  @TestMethod
  public async startsAnotherHostWhenThePublishedOneIsGone(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-thc-");
    const dataDirectory = await TerminalHostConnectorTests.createDataDirectoryAsync(folder.path);
    const gone = new RuntimeDiscovery(LocalEndpointFixture.unanswered(dataDirectory.terminalHostSocket), "gone-token", 1, process.execPath, RuntimeBuild.identity.productVersion, RuntimeBuild.identity.protocolVersion,
      RuntimeBuild.identity.fingerprint);
    await writeFile(dataDirectory.terminalHostFile, `${JSON.stringify(gone.toJson())}\n`);
    const starter = new InProcessStarter();
    const connector = TerminalHostConnectorTests.create(dataDirectory, starter, 1_000);
    try {
      const client = await connector.connectAsync(new ClientListenerFixture());
      client.close();

      Assert.areEqual(1, starter.starts.length);
    }
    finally {
      await starter.stopAsync();
    }
  }

  @TestMethod
  public async logsAPublishedHostThatRunsButCannotBeReachedAndNotOneThatHasEnded(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-thc-");
    const dataDirectory = await TerminalHostConnectorTests.createDataDirectoryAsync(folder.path);
    const lines: string[] = [];
    const connector = new TerminalHostConnector(dataDirectory, "win32", {}, new InProcessStarter(), RuntimeBuild.identity, new ClientSettings(), t => void lines.push(t));
    const ended = spawn(process.execPath, ["-e", "0"], { stdio: "ignore" });
    await once(ended, "exit");

    await TerminalHostConnectorTests.publishAsync(dataDirectory, LocalEndpointFixture.unanswered(dataDirectory.terminalHostSocket), ended.pid ?? 0);
    const whenEnded = await connector.findAsync(new ClientListenerFixture());
    const linesWhenEnded = lines.length;
    await TerminalHostConnectorTests.publishAsync(dataDirectory, LocalEndpointFixture.unanswered(dataDirectory.terminalHostSocket), process.pid);
    const whenRunning = await connector.findAsync(new ClientListenerFixture());

    Assert.isNull(whenEnded);
    Assert.areEqual(0, linesWhenEnded);
    Assert.isNull(whenRunning);
    Assert.areEqual(1, lines.length);
    Assert.isTrue(lines[0]?.startsWith(`The terminal host, process ${process.pid}, can't be reached though a process with its ID runs, so terminals it may still hold `
      + "don't come back: RuntimeUnreachableException: ") === true, lines[0]);
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async failsAFindWhileAPublishedHostHoldsItsFolderButCannotBeReached(isSeparate: boolean): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-thc-");
    const dataDirectory = await TerminalHostConnectorTests.createDataDirectoryAsync(folder.path);
    const id = isSeparate ? path.basename(Installation.locate(dataDirectory.root, process.execPath, "win32")) : undefined;
    const options = new TerminalHostOptions(dataDirectory, 1_000, undefined, id);
    const connector = TerminalHostConnectorTests.create(dataDirectory, new InProcessStarter(), 1_000);
    using owner = OwnershipLock.acquire(new DataDirectory(path.dirname(options.libraryFolder)));
    await TerminalHostConnectorTests.publishAsync(dataDirectory, LocalEndpointFixture.unanswered(options.socket), process.pid);
    if (isSeparate)
      await rename(dataDirectory.terminalHostFile, options.discoveryFile);

    const whenHeld = await Assert.throwsAsync(() => connector.findAsync(new ClientListenerFixture()), RuntimeUnreachableException);
    owner.release();
    const whenLeft = await connector.findAsync(new ClientListenerFixture());

    Assert.isNotNull(whenHeld);
    Assert.isNull(whenLeft);
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async failsAListAnAttachAndAForgetWhenTheAccountCheckRefusesAHostThatHoldsItsFolder(isRefusedByHost: boolean): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-thc-");
    const dataDirectory = await TerminalHostConnectorTests.createDataDirectoryAsync(folder.path);
    const server = createServer(t => void t.destroy());
    const ended = spawn(process.execPath, ["-e", "0"], { stdio: "ignore" });
    await once(ended, "exit");
    const starter = new InProcessStarter();
    const link = new HeldTerminalLink(TerminalHostConnectorTests.create(dataDirectory, starter, 1_000), new PassThrough());
    const name = new HeldTerminalName("notes", "shell");
    const accounts = mock.method(PeerAccountCheck.prototype, "isSameAccount", () => isRefusedByHost);
    using _owner = OwnershipLock.acquire(new DataDirectory(path.dirname(new TerminalHostOptions(dataDirectory).libraryFolder)));
    try {
      const endpoint = String(await LocalEndpointFixture.openAsync(server, dataDirectory.terminalHostSocket));
      await TerminalHostConnectorTests.publishAsync(dataDirectory, endpoint, ended.pid ?? 0);

      for (const callAsync of [() => link.listAsync("notes"), () => link.attachAsync(name), () => link.forgetAsync(name)]) {
        const refused = await Assert.throwsAsync(callAsync, TerminalHostUnreachableException);
        Assert.isTrue(isRefusedByHost ? refused.cause instanceof HandshakeClosedException : refused.cause instanceof PeerAccountException, String(refused.cause));
      }
      Assert.areEqual(0, starter.starts.length);
    }
    finally {
      accounts.mock.restore();
      await link.closeAsync();
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  }

  @TestMethod
  public async failsAFindOfAnotherBuildsHostWithoutALockWhileItsProcessRuns(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-thc-");
    const dataDirectory = await TerminalHostConnectorTests.createDataDirectoryAsync(folder.path);
    const connector = TerminalHostConnectorTests.create(dataDirectory, new InProcessStarter(), 1_000);
    const ended = spawn(process.execPath, ["-e", "0"], { stdio: "ignore" });
    await once(ended, "exit");

    await TerminalHostConnectorTests.publishAsync(dataDirectory, LocalEndpointFixture.unanswered(dataDirectory.terminalHostSocket), process.pid, "earlier-build");
    const whenRunning = await Assert.throwsAsync(() => connector.findAsync(new ClientListenerFixture()), RuntimeUnreachableException);
    await TerminalHostConnectorTests.publishAsync(dataDirectory, LocalEndpointFixture.unanswered(dataDirectory.terminalHostSocket), ended.pid ?? 0, "earlier-build");
    const whenEnded = await connector.findAsync(new ClientListenerFixture());

    Assert.isNotNull(whenRunning);
    Assert.isNull(whenEnded);
  }

  @TestMethod
  public async leavesAHostThatStillRunsButFailsTheHandshakeAndStartsNoOther(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-thc-");
    const dataDirectory = await TerminalHostConnectorTests.createDataDirectoryAsync(folder.path);
    await using closing = await TerminalHostConnectorTests.listenClosingAsync(dataDirectory.terminalHostSocket);
    await TerminalHostConnectorTests.publishAsync(dataDirectory, closing.endpoint, process.pid);
    const starter = new InProcessStarter();

    await Assert.throwsAsync(() => TerminalHostConnectorTests.create(dataDirectory, starter, 1_000).connectAsync(new ClientListenerFixture()), HandshakeClosedException);

    Assert.areEqual(0, starter.starts.length);
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  public async refusesAHostPublishedAtAnotherAddressAndStartsNoOther(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-thc-");
    const dataDirectory = await TerminalHostConnectorTests.createDataDirectoryAsync(folder.path);
    const starter = new InProcessStarter();

    for (const address of ["tcp://127.0.0.1:4100", path.join(folder.path, "other.sock")]) {
      await TerminalHostConnectorTests.publishAsync(dataDirectory, address, process.pid);
      await Assert.throwsAsync(() => TerminalHostConnectorTests.create(dataDirectory, starter, 1_000).connectAsync(new ClientListenerFixture()), EndpointRefusedException);
    }

    Assert.areEqual(0, starter.starts.length);
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  @TestData(false)
  @TestData(true)
  public async contactsNoSocketOfAHostPublishedInAnotherFolder(isSeparate: boolean): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-thc-");
    const directory = await TerminalHostConnectorTests.createDataDirectoryAsync(folder.path);
    const id = path.basename(Installation.locate(directory.root, process.execPath, "win32"));
    const options = isSeparate ? new TerminalHostOptions(directory, 1_000, undefined, id) : new TerminalHostOptions(directory);
    const servers = [0, 0].map(() => createServer());
    let connections = 0;
    const starter = new InProcessStarter();
    using _owner = isSeparate ? OwnershipLock.acquire(new DataDirectory(path.dirname(options.libraryFolder))) : null;
    try {
      for (const [index, server] of servers.entries()) {
        server.on("connection", t => {
          connections++;
          t.destroy();
        });
        await LocalEndpointFixture.openAsync(server, index === 0 ? options.socket : path.join(folder.path, "other", path.basename(options.socket)));
      }
      const discovery = new RuntimeDiscovery(path.join(folder.path, "other", path.basename(options.socket)), "host-token", process.pid, process.execPath,
        RuntimeBuild.identity.productVersion, RuntimeBuild.identity.protocolVersion, RuntimeBuild.identity.fingerprint);
      await writeFile(options.discoveryFile, `${JSON.stringify(discovery.toJson())}\n`);

      await Assert.throwsAsync(() => TerminalHostConnectorTests.create(directory, starter, 1_000).connectAsync(new ClientListenerFixture()), EndpointRefusedException);
    }
    finally {
      for (const server of servers)
        await new Promise<void>(resolve => server.close(() => resolve()));
    }

    Assert.areEqual("0,0", [connections, starter.starts.length].join());
  }

  @TestMethod
  public async startsAHostPastTheLeftoverRecordOfAnEndedOneAtAnotherAddress(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-thc-");
    const directory = await TerminalHostConnectorTests.createDataDirectoryAsync(folder.path);
    const ended = spawn(process.execPath, ["-e", "0"], { stdio: "ignore" });
    await once(ended, "exit");
    await TerminalHostConnectorTests.publishAsync(directory, "/moved/terminal-host.sock", ended.pid ?? 0);
    const starter = new InProcessStarter();
    const resolving = mock.method(OwnEndpoint, "resolveAsync", () => Promise.reject(new EndpointRefusedException("/moved/terminal-host.sock")), { times: 1 });
    try {
      (await TerminalHostConnectorTests.create(directory, starter, 1_000).connectAsync(new ClientListenerFixture())).close();

      Assert.areEqual(1, starter.starts.length);
    }
    finally {
      resolving.mock.restore();
      await starter.stopAsync();
    }
  }

  @TestMethod
  public async startsAHostWhenThePublishedOneFailsTheHandshakeAndHasEnded(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-thc-");
    const dataDirectory = await TerminalHostConnectorTests.createDataDirectoryAsync(folder.path);
    await using closing = await TerminalHostConnectorTests.listenClosingAsync(dataDirectory.terminalHostSocket);
    const ended = spawn(process.execPath, ["-e", "0"], { stdio: "ignore" });
    await once(ended, "exit");
    await TerminalHostConnectorTests.publishAsync(dataDirectory, closing.endpoint, ended.pid ?? 0);
    const starter = new InProcessStarter();
    try {
      const client = await TerminalHostConnectorTests.create(dataDirectory, starter, 1_000).connectAsync(new ClientListenerFixture());
      client.close();

      Assert.areEqual(1, starter.starts.length);
    }
    finally {
      await starter.stopAsync();
    }
  }

  @TestMethod
  public async opensAnotherHostAfterMovingAndReachesTheFirstOneOnReturn(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-thc-");
    const dataDirectory = await TerminalHostConnectorTests.createDataDirectoryAsync(folder.path);
    const starter = new InProcessStarter();
    starter.platform = process.platform;
    let moved = false;
    starter.peers = { accept: () => undefined, isRuntimeAsync: () => Promise.resolve(!moved) };
    const original = new TerminalHostConnector(dataDirectory, process.platform, {}, starter, RuntimeBuild.identity, new ClientSettings(), () => undefined);
    const notices: string[] = [];
    const diagnostics: string[] = [];
    const createMoved = (mount: string): TerminalHostConnector => {
      const environment = { APPIMAGE: "/apps/other.AppImage", APPDIR: mount };
      const connector = new TerminalHostConnector(dataDirectory, process.platform, environment, starter, RuntimeBuild.identity, new ClientSettings(), t => diagnostics.push(t),
        `${mount}/app`);
      connector.notify = post => {
        Assert.areEqual("Terminals are still running in another copy of this app", post.title);
        Assert.areEqual("To use them, open the app from its old folder. New terminals open here.", post.text);
        notices.push(post.kind.text);
      };
      return connector;
    };
    const name = new HeldTerminalName("notes", "shell");
    const library = await HeldTerminalLinkFixture.writeLibraryAsync(folder.path);
    const request = new HeldTerminalStart(name, library, "/bin/sh", [], null, 80, 24, folder.path, {}, false);
    try {
      const first = new HeldTerminalLink(original, new PassThrough());
      const shell = await first.startAsync(request);
      const output = new OutputCollectorFixture(t => shell.onData(t));
      shell.write("original");
      await output.waitForAsync("original");
      await first.closeAsync();
      const published = (await stat(dataDirectory.terminalHostFile)).ino;
      moved = true;
      let acceptsMoved = true;
      starter.peers = { accept: () => undefined, isRuntimeAsync: () => Promise.resolve(acceptsMoved) };
      const other = createMoved("/first");
      const second = new HeldTerminalLink(other, new PassThrough());
      Assert.areEqual(0, (await second.listAsync("notes")).length);
      Assert.areEqual("desktop.otherTerminals", notices.join());
      Assert.isNull(await other.readProcessIdAsync());
      const newShell = await second.startAsync(request);
      const newOutput = new OutputCollectorFixture(t => newShell.onData(t));
      newShell.write("moved");
      await newOutput.waitForAsync("moved");
      Assert.areEqual(process.pid, await other.readProcessIdAsync());
      await second.closeAsync();
      Assert.areEqual("desktop.otherTerminals", notices.join());
      acceptsMoved = false;
      await Assert.throwsAsync(() => other.connectAsync(new ClientListenerFixture()), ConnectionRefusedException);
      Assert.areEqual(2, starter.starts.length);
      acceptsMoved = true;
      const restarted = new HeldTerminalLink(createMoved("/second"), new PassThrough());
      Assert.areEqual("moved", (await restarted.attachAsync(name)).attachment.replay.text);
      await restarted.closeAsync();
      Assert.areEqual("desktop.otherTerminals,desktop.otherTerminals", notices.join());
      Assert.isTrue(published === (await stat(dataDirectory.terminalHostFile)).ino);
      moved = false;
      const returned = new HeldTerminalLink(original, new PassThrough());
      Assert.areEqual("original", (await returned.attachAsync(name)).attachment.replay.text);
      await returned.closeAsync();
      const primary = starter.hosts[0];
      Assert.isNotNull(primary);
      primary?.requestStop();
      await primary?.waitForStopAsync();
      const remaining = new HeldTerminalLink(createMoved("/second"), new PassThrough());
      Assert.areEqual("moved", (await remaining.attachAsync(name)).attachment.replay.text);
      await remaining.closeAsync();
      await writeFile(dataDirectory.terminalHostFile, "{");
      const recovered = new HeldTerminalLink(createMoved("/third"), new PassThrough());
      Assert.areEqual("moved", (await recovered.attachAsync(name)).attachment.replay.text);
      await recovered.closeAsync();
      Assert.areEqual(1, diagnostics.length);
      await Assert.throwsAsync(() => original.findAsync(new ClientListenerFixture()), DiscoveryUnreadableException);
      Assert.areEqual(2, notices.length);
      Assert.areEqual(2, starter.starts.length);
    }
    finally {
      await starter.stopAsync();
    }
  }

  @TestMethod
  @TestData(false, false)
  @TestData(true, false)
  @TestData(false, true)
  @TestData(true, true)
  public async readsADamagedSeparateRecordOnlyWhileItsHostOwnsTheFolder(connect: boolean, held: boolean): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-thc-");
    const directory = await TerminalHostConnectorTests.createDataDirectoryAsync(folder.path);
    const starter = new InProcessStarter();
    const connector = TerminalHostConnectorTests.create(directory, starter, 1_000);
    const id = path.basename(Installation.locate(directory.root, process.execPath, "win32"));
    const separate = new TerminalHostOptions(directory, 1_000, undefined, id);
    try {
      (await connector.connectAsync(new ClientListenerFixture())).close();
      await writeFile(separate.discoveryFile, "{");
      const open = () => connect ? connector.connectAsync(new ClientListenerFixture()) : connector.findAsync(new ClientListenerFixture());
      if (held) {
        using _owner = OwnershipLock.acquire(new DataDirectory(path.dirname(separate.libraryFolder)));
        await Assert.throwsAsync(open, DiscoveryUnreadableException);
      }
      else {
        const client = await open();
        Assert.isNotNull(client);
        client?.close();
      }
      Assert.areEqual(1, starter.starts.length);
    }
    finally {
      await starter.stopAsync();
    }
  }

  @TestMethod
  public async usesTheConnectedPrimaryInsteadOfAStaleSeparateProcessId(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-thc-");
    const directory = await TerminalHostConnectorTests.createDataDirectoryAsync(folder.path);
    const starter = new InProcessStarter();
    const connector = TerminalHostConnectorTests.create(directory, starter, 1_000);
    const id = path.basename(Installation.locate(directory.root, process.execPath, "win32"));
    const file = new TerminalHostOptions(directory, 1_000, undefined, id).discoveryFile;
    try {
      (await connector.connectAsync(new ClientListenerFixture())).close();
      const stale = new RuntimeDiscovery(LocalEndpointFixture.unanswered(new TerminalHostOptions(directory, 1_000, undefined, id).socket), "stale", process.ppid, process.execPath, RuntimeBuild.identity.productVersion,
        RuntimeBuild.identity.protocolVersion, RuntimeBuild.identity.fingerprint);
      await writeFile(file, JSON.stringify(stale.toJson()));
      const fresh = TerminalHostConnectorTests.create(directory, starter, 1_000);
      const separate = new DataDirectory(path.join(directory.terminalHostFolder, id));
      Assert.areEqual(process.pid, await fresh.readProcessIdAsync());
      {
        using _owner = OwnershipLock.acquire(separate);
        Assert.areEqual(process.ppid, await fresh.readProcessIdAsync());
        const client = await connector.connectAsync(new ClientListenerFixture());
        Assert.areEqual(process.pid, await connector.readProcessIdAsync());
        client.close();
        const other = new RuntimeDiscovery(stale.endpoint, "other", process.ppid, path.join(folder.path, "other"), stale.productVersion,
          stale.protocolVersion, stale.build);
        await writeFile(file, JSON.stringify(other.toJson()));
        Assert.areEqual(process.pid, await fresh.readProcessIdAsync());
        await writeFile(file, JSON.stringify(stale.toJson()));
      }
      Assert.areEqual(process.pid, await fresh.readProcessIdAsync());
    }
    finally {
      await starter.stopAsync();
    }
  }

  @TestMethod
  public async passesOnATokenRefusalEvenAfterMoving(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-thc-");
    const directory = await TerminalHostConnectorTests.createDataDirectoryAsync(folder.path);
    const starter = new InProcessStarter();
    const moved = new TerminalHostConnector(directory, "win32", {}, starter, RuntimeBuild.identity, new ClientSettings(), () => undefined, path.join(folder.path, "other"));
    let warned = false;
    moved.notify = () => {
      warned = true;
    };
    try {
      (await TerminalHostConnectorTests.create(directory, starter, 1_000).connectAsync(new ClientListenerFixture())).close();
      const running = await DiscoveryReader.readFileAsync(directory.terminalHostFile);
      if (Object.isNull(running))
        throw new Error("The test host did not publish its endpoint.");
      const invalid = new RuntimeDiscovery(running.endpoint, "wrong", process.pid, process.execPath, RuntimeBuild.identity.productVersion,
        RuntimeBuild.identity.protocolVersion, RuntimeBuild.identity.fingerprint);
      await writeFile(directory.terminalHostFile, JSON.stringify(invalid.toJson()));

      const refusal = await Assert.throwsAsync(() => moved.connectAsync(new ClientListenerFixture()), ConnectionRefusedException);

      Assert.areEqual("The capability token is not valid for this terminal host.", refusal.message);
      Assert.isFalse(warned);
      Assert.areEqual(1, starter.starts.length);
    }
    finally {
      await starter.stopAsync();
    }
  }

  @TestMethod
  public async aDifferentBuildInAnotherFolderCannotStartAnotherHostAfterABuildMismatch(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-thc-");
    const directory = await TerminalHostConnectorTests.createDataDirectoryAsync(folder.path);
    const starter = new InProcessStarter();
    try {
      (await TerminalHostConnectorTests.create(directory, starter, 1_000).connectAsync(new ClientListenerFixture())).close();
      const build = new BuildIdentity("9.9.9", BuildIdentity.supportedProtocolVersion, "other-build");
      const moved = new TerminalHostConnector(directory, "win32", {}, starter, build, new ClientSettings(), () => undefined, path.join(folder.path, "other"));
      const refused = await Assert.throwsAsync(() => moved.connectAsync(new ClientListenerFixture()), ConnectionRefusedException);
      Assert.areEqual("The terminal host belongs to another build of the app.", refused.message);
      Assert.areEqual(1, starter.starts.length);
    }
    finally {
      await starter.stopAsync();
    }
  }

  @TestMethod
  public async passesOnARefusalFromTheRunningHost(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-thc-");
    const dataDirectory = await TerminalHostConnectorTests.createDataDirectoryAsync(folder.path);
    const starter = new InProcessStarter();
    starter.peers = new AnsweringPeerCheckFixture(false);
    const connector = TerminalHostConnectorTests.create(dataDirectory, starter, 1_000);
    try {
      await Assert.throwsAsync(() => connector.connectAsync(new ClientListenerFixture()), ConnectionRefusedException);
      await Assert.throwsAsync(() => connector.connectAsync(new ClientListenerFixture()), ConnectionRefusedException);

      Assert.areEqual(1, starter.starts.length);
    }
    finally {
      await starter.stopAsync();
    }
  }

  @TestMethod
  @TestData(0)
  @TestData(300)
  public async givesUpOnAHostThatDoesNotPublishInTimeAfterWaitingForWhatTimeIsLeft(launchTimeout: number): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-thc-");
    const dataDirectory = await TerminalHostConnectorTests.createDataDirectoryAsync(folder.path);
    const starter = new InProcessStarter();
    starter.isPublishing = false;

    const exception = await Assert.throwsAsync(() => TerminalHostConnectorTests.create(dataDirectory, starter, launchTimeout).connectAsync(new ClientListenerFixture()),
      TerminalHostUnreachedException);

    Assert.areEqual("The terminal host did not start in time.", exception.message);
  }

  private static async listenClosingAsync(socket: string): Promise<ClosingListenerFixture> {
    const server = createServer(t => {
      t.destroy();
      server.close();
    });
    return new ClosingListenerFixture(server, String(await LocalEndpointFixture.openAsync(server, socket)));
  }

  private static async publishAsync(dataDirectory: DataDirectory, endpoint: string, processId: number, build: string = RuntimeBuild.identity.fingerprint): Promise<void> {
    const discovery = new RuntimeDiscovery(endpoint, "host-token", processId, process.execPath, RuntimeBuild.identity.productVersion,
      RuntimeBuild.identity.protocolVersion, build);
    await writeFile(dataDirectory.terminalHostFile, `${JSON.stringify(discovery.toJson())}\n`);
  }

  private static create(dataDirectory: DataDirectory, starter: IProcessStarter, launchTimeout: number): TerminalHostConnector {
    return new TerminalHostConnector(dataDirectory, "win32", {}, starter, RuntimeBuild.identity, new ClientSettings(), () => undefined, process.execPath, "entry.js", 60_000,
      launchTimeout);
  }

  private static async createDataDirectoryAsync(folder: string): Promise<DataDirectory> {
    const dataDirectory = new DataDirectory(path.join(folder, "data"));
    await mkdir(dataDirectory.discoveryFolder, { recursive: true });
    await mkdir(dataDirectory.logsFolder, { recursive: true });
    return dataDirectory;
  }
}
