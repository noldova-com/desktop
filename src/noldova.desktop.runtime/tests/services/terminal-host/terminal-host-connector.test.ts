/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { type Server, createServer } from "node:net";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { TerminalHostUnreachedException } from "../../../src/exceptions/terminal-host-unreached.exception.js";
import { ClientSettings } from "../../../src/models/client-settings.js";
import { ConnectionRefusedException } from "../../../src/exceptions/connection-refused.exception.js";
import { HandshakeClosedException } from "../../../src/exceptions/handshake-closed.exception.js";
import { DataDirectory } from "../../../src/services/data-directory/data-directory.js";
import type { IProcessStarter } from "../../../src/interfaces/i-process-starter.js";
import { RuntimeBuild } from "../../../src/models/runtime-build.js";
import { RuntimeDiscovery } from "../../../src/models/runtime-discovery.js";
import type { IRuntimePeerCheck } from "../../../src/interfaces/i-runtime-peer-check.js";
import { TerminalHostOptions } from "../../../src/models/terminal-host-options.js";
import { TerminalHost } from "../../../src/services/terminal-host/terminal-host.js";
import { TerminalHostConnector } from "../../../src/services/terminal-host/terminal-host-connector.js";
import { TerminalHostEntry } from "../../../src/services/terminal-host/terminal-host-entry.js";
import { AnsweringPeerCheckFixture } from "../../fixtures/answering-peer-check.fixture.js";
import { ClientListenerFixture } from "../../fixtures/client-listener.fixture.js";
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

  public constructor(server: Server) {
    this.server = server;
  }

  public get port(): number {
    const address = this.server.address();
    return Object.isNull(address) || Object.isString(address) ? 0 : address.port;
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

  public async startAsync(executable: string, launchArguments: readonly string[], _environment: NodeJS.ProcessEnv, errorFile: string): Promise<number> {
    this.starts.push(new RecordedStart(executable, launchArguments, errorFile));
    if (this.isPublishing)
      this.hosts.push(await TerminalHost.startAsync(TerminalHostOptions.parse(launchArguments.slice(1)), "win32", this.peers, new TextOutputFixture()));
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
      Assert.areEqual("runtime", first.clientName);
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
    await TerminalHostConnectorTests.publishAsync(dataDirectory, 1, 4343);
    const after = await connector.readProcessIdAsync();

    Assert.isNull(before);
    Assert.areEqual(4343, after);
  }

  @TestMethod
  public async startsAnotherHostWhenThePublishedOneIsGone(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-thc-");
    const dataDirectory = await TerminalHostConnectorTests.createDataDirectoryAsync(folder.path);
    const gone = new RuntimeDiscovery("tcp://127.0.0.1:1", "gone-token", 1, process.execPath, RuntimeBuild.identity.productVersion, RuntimeBuild.identity.protocolVersion,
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

    await TerminalHostConnectorTests.publishAsync(dataDirectory, 1, ended.pid ?? 0);
    const whenEnded = await connector.findAsync(new ClientListenerFixture());
    const linesWhenEnded = lines.length;
    await TerminalHostConnectorTests.publishAsync(dataDirectory, 1, process.pid);
    const whenRunning = await connector.findAsync(new ClientListenerFixture());

    Assert.isNull(whenEnded);
    Assert.areEqual(0, linesWhenEnded);
    Assert.isNull(whenRunning);
    Assert.areEqual(1, lines.length);
    Assert.isTrue(lines[0]?.startsWith(`The terminal host, process ${process.pid}, can't be reached though a process with its ID runs, so terminals it may still hold `
      + "don't come back: RuntimeUnreachableException: ") === true, lines[0]);
  }

  @TestMethod
  public async leavesAHostThatStillRunsButFailsTheHandshakeAndStartsNoOther(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-thc-");
    const dataDirectory = await TerminalHostConnectorTests.createDataDirectoryAsync(folder.path);
    await using closing = await TerminalHostConnectorTests.listenClosingAsync();
    await TerminalHostConnectorTests.publishAsync(dataDirectory, closing.port, process.pid);
    const starter = new InProcessStarter();

    await Assert.throwsAsync(() => TerminalHostConnectorTests.create(dataDirectory, starter, 1_000).connectAsync(new ClientListenerFixture()), HandshakeClosedException);

    Assert.areEqual(0, starter.starts.length);
  }

  @TestMethod
  public async startsAHostWhenThePublishedOneFailsTheHandshakeAndHasEnded(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-thc-");
    const dataDirectory = await TerminalHostConnectorTests.createDataDirectoryAsync(folder.path);
    await using closing = await TerminalHostConnectorTests.listenClosingAsync();
    const ended = spawn(process.execPath, ["-e", "0"], { stdio: "ignore" });
    await once(ended, "exit");
    await TerminalHostConnectorTests.publishAsync(dataDirectory, closing.port, ended.pid ?? 0);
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

  private static async listenClosingAsync(): Promise<ClosingListenerFixture> {
    const server = createServer(t => t.destroy());
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    return new ClosingListenerFixture(server);
  }

  private static async publishAsync(dataDirectory: DataDirectory, port: number, processId: number): Promise<void> {
    const discovery = new RuntimeDiscovery(`tcp://127.0.0.1:${port}`, "host-token", processId, process.execPath, RuntimeBuild.identity.productVersion,
      RuntimeBuild.identity.protocolVersion, RuntimeBuild.identity.fingerprint);
    await writeFile(dataDirectory.terminalHostFile, `${JSON.stringify(discovery.toJson())}\n`);
  }

  private static create(dataDirectory: DataDirectory, starter: IProcessStarter, launchTimeout: number): TerminalHostConnector {
    return new TerminalHostConnector(dataDirectory, "win32", {}, starter, RuntimeBuild.identity, new ClientSettings(), () => undefined, "node", "entry.js", 60_000,
      launchTimeout);
  }

  private static async createDataDirectoryAsync(folder: string): Promise<DataDirectory> {
    const dataDirectory = new DataDirectory(path.join(folder, "data"));
    await mkdir(dataDirectory.discoveryFolder, { recursive: true });
    await mkdir(dataDirectory.logsFolder, { recursive: true });
    return dataDirectory;
  }
}
