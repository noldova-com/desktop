/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { spawn } from "node:child_process";
import { EventEmitter, once } from "node:events";
import { existsSync } from "node:fs";
import { mkdir, readFile, watch, writeFile } from "node:fs/promises";
import type { Socket } from "node:net";
import path from "node:path";
import { PassThrough } from "node:stream";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { ClientSettings } from "../../../src/models/client-settings.js";
import { ConnectionRefusedException } from "../../../src/exceptions/connection-refused.exception.js";
import { DataDirectory } from "../../../src/services/data-directory/data-directory.js";
import { DiscoveryReader } from "../../../src/services/discovery/discovery.reader.js";
import { Endpoint } from "../../../src/models/endpoint.js";
import { RuntimeBuild } from "../../../src/models/runtime-build.js";
import { RuntimeClient } from "../../../src/services/client/runtime-client.js";
import type { RuntimeDiscovery } from "../../../src/models/runtime-discovery.js";
import type { IRuntimePeerCheck } from "../../../src/interfaces/i-runtime-peer-check.js";
import { TerminalHostOptions } from "../../../src/models/terminal-host-options.js";
import { TerminalHost } from "../../../src/services/terminal-host/terminal-host.js";
import { TerminalHostEntry } from "../../../src/services/terminal-host/terminal-host-entry.js";
import { ClientListenerFixture } from "../../fixtures/client-listener.fixture.js";
import { CoverageEnvironmentFixture } from "../../fixtures/coverage-environment.fixture.js";
import { SocketFolderFixture } from "../../fixtures/socket-folder.fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";

@TestClass
export class TerminalHostTests {
  private static readonly ANY_RUNTIME: IRuntimePeerCheck = { accept: (_socket: Socket) => undefined, isRuntimeAsync: () => Promise.resolve(true) };
  private static readonly USAGE: string = "Usage: terminal-host-entry --data-dir <absolute path> [--idle-grace <milliseconds>]";

  @TestMethod
  public async publishesItsEndpointServesTheRuntimeAndStopsOnceIdle(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-th-");
    const dataDirectory = await TerminalHostTests.createDataDirectoryAsync(folder.path);
    const host = await TerminalHost.startAsync(new TerminalHostOptions(dataDirectory, 50), process.platform, TerminalHostTests.ANY_RUNTIME, new TextOutputFixture());
    const discovery = await DiscoveryReader.readFileAsync(dataDirectory.terminalHostFile);
    const listener = new ClientListenerFixture();

    const client = await RuntimeClient.connectAsync(Endpoint.parse(discovery?.endpoint ?? String.empty), discovery?.token ?? String.empty, RuntimeBuild.identity, "runtime",
      listener, new ClientSettings());
    const isIdleWhileConnected = host.isIdle;
    client.close();
    await host.waitForStopAsync();

    Assert.areEqual(process.pid, discovery?.processId);
    Assert.areEqual(process.execPath, discovery?.executablePath);
    Assert.areEqual(RuntimeBuild.identity.fingerprint, discovery?.build);
    Assert.isFalse(isIdleWhileConnected);
    Assert.isFalse(host.isIdle);
    Assert.isFalse(existsSync(dataDirectory.terminalHostFile));
    Assert.areEqual(dataDirectory.terminalHostFile, host.discoveryFile);
  }

  @TestMethod
  public async keepsADiscoveryFileThatAnotherHostReplacedAndStopsOnce(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-th-");
    const dataDirectory = await TerminalHostTests.createDataDirectoryAsync(folder.path);
    const host = await TerminalHost.startAsync(new TerminalHostOptions(dataDirectory, 60_000), "win32", TerminalHostTests.ANY_RUNTIME, new TextOutputFixture());
    await writeFile(dataDirectory.terminalHostFile, "another host\n");

    host.requestStop();
    host.requestStop();
    host.handleIdle();
    await host.waitForStopAsync();

    Assert.areEqual("another host\n", await readFile(dataDirectory.terminalHostFile, "utf8"));
  }

  @TestMethod
  public async closesItsListenerWhenItCannotListenOrPublish(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-th-");
    const unpublished = new DataDirectory(path.join(folder.path, "unpublished"));
    const otherPlatform = process.platform === "win32" ? "linux" : "win32";
    const dataDirectory = await TerminalHostTests.createDataDirectoryAsync(folder.path);
    await mkdir(dataDirectory.terminalHostFile);

    await Assert.throwsAsync(() => TerminalHost.startAsync(new TerminalHostOptions(unpublished), otherPlatform, TerminalHostTests.ANY_RUNTIME, new TextOutputFixture()), Error);
    await Assert.throwsAsync(() => TerminalHost.startAsync(new TerminalHostOptions(dataDirectory), "win32", TerminalHostTests.ANY_RUNTIME, new TextOutputFixture()), Error);

    Assert.isFalse(existsSync(path.join(folder.path, "unpublished")));
  }

  @TestMethod
  public async explainsItsUsageAndReportsAFailureToStart(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-th-");
    const usage = new PassThrough({ encoding: "utf8" });
    const failure = new PassThrough({ encoding: "utf8" });

    const usageCode = await TerminalHostEntry.runAsync(["--idle-grace", "5"], process.platform, process.env, new EventEmitter(), usage, TerminalHostTests.ANY_RUNTIME);
    const failureCode = await TerminalHostEntry.runAsync(["--data-dir", path.join(folder.path, "missing")], "win32", process.env, new EventEmitter(), failure,
      TerminalHostTests.ANY_RUNTIME);

    Assert.areEqual(2, usageCode);
    Assert.areEqual(`ArgumentException: The --data-dir argument is required. (Parameter 'arguments')\n${TerminalHostTests.USAGE}\n`, TerminalHostTests.read(usage));
    Assert.areEqual(1, failureCode);
    Assert.isTrue(TerminalHostTests.read(failure).startsWith("Error: "));
  }

  @TestMethod
  public async runsUntilASignalStopsItAndReportsAnUncaughtFailure(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-th-");
    const dataDirectory = await TerminalHostTests.createDataDirectoryAsync(folder.path);
    const signals = new EventEmitter();
    const error = new PassThrough({ encoding: "utf8" });
    const published = TerminalHostTests.waitForListenerAsync(signals, "uncaughtExceptionMonitor");

    const running = TerminalHostEntry.runAsync(["--data-dir", dataDirectory.root, "--idle-grace", "60000"], process.platform, process.env, signals, error,
      TerminalHostTests.ANY_RUNTIME);
    await published;
    signals.emit("uncaughtExceptionMonitor", new Error("A listener broke."));
    signals.emit("SIGTERM");
    const code = await running;

    Assert.areEqual(0, code);
    Assert.isTrue(TerminalHostTests.read(error).startsWith("Error: A listener broke."));
    Assert.areEqual(0, signals.listenerCount("SIGTERM"));
    Assert.isFalse(existsSync(dataDirectory.terminalHostFile));
  }

  @TestMethod
  public async settlesTheExitCodeARunEndsWith(): Promise<void> {
    const error = new PassThrough({ encoding: "utf8" });
    const ended: Pick<NodeJS.Process, "exitCode"> = { exitCode: undefined };
    const failed: Pick<NodeJS.Process, "exitCode"> = { exitCode: undefined };

    await TerminalHostEntry.settleAsync(Promise.resolve(0), error, ended);
    await TerminalHostEntry.settleAsync(Promise.reject(new Error("The host broke.")), error, failed);

    Assert.areEqual(0, ended.exitCode);
    Assert.areEqual(1, failed.exitCode);
    Assert.isTrue(TerminalHostTests.read(error).startsWith("Error: The host broke."));
  }

  @TestMethod
  public async runsAsAProgramThatRefusesAProcessOutsideNodeMode(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-th-");
    const dataDirectory = await TerminalHostTests.createDataDirectoryAsync(folder.path);
    const environment = CoverageEnvironmentFixture.forChild(process.env);
    delete environment["ELECTRON_RUN_AS_NODE"];
    const child = spawn(process.execPath, [TerminalHostEntry.entryPath, "--data-dir", dataDirectory.root, "--idle-grace", "1000"], {
      env: environment,
      stdio: ["ignore", "ignore", "pipe"],
      windowsHide: true
    });
    let output = String.empty;
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => output += chunk);
    const exited = once(child, "exit");

    const discovery = await TerminalHostTests.waitForDiscoveryAsync(dataDirectory, Number(child.pid));
    const refused = await Assert.throwsAsync(() => RuntimeClient.connectAsync(Endpoint.parse(discovery.endpoint), discovery.token, RuntimeBuild.identity, "runtime",
      new ClientListenerFixture(), new ClientSettings()), ConnectionRefusedException);
    const [code] = await exited;

    Assert.areEqual("Only the runtime of the same person and app may connect to the terminal host.", refused.message);
    Assert.areEqual(0, code);
    Assert.isTrue(output.includes("is not from the same person's runtime of this app, so it was refused."), output);
    Assert.isFalse(existsSync(dataDirectory.terminalHostFile));
  }

  private static async createDataDirectoryAsync(folder: string): Promise<DataDirectory> {
    const dataDirectory = new DataDirectory(path.join(folder, "data"));
    await mkdir(dataDirectory.discoveryFolder, { recursive: true });
    await mkdir(dataDirectory.logsFolder, { recursive: true });
    return dataDirectory;
  }

  private static async waitForDiscoveryAsync(dataDirectory: DataDirectory, processId: number): Promise<RuntimeDiscovery> {
    const watcher = new AbortController();
    const changes = watch(dataDirectory.discoveryFolder, { signal: watcher.signal });
    try {
      const current = await DiscoveryReader.readFileAsync(dataDirectory.terminalHostFile).catch(() => null);
      if (current?.processId === processId)
        return current;
      for await (const _change of changes) {
        const discovery = await DiscoveryReader.readFileAsync(dataDirectory.terminalHostFile).catch(() => null);
        if (discovery?.processId === processId)
          return discovery;
      }
      throw new Error("The folder watch ended.");
    }
    finally {
      watcher.abort();
    }
  }

  private static read(stream: PassThrough): string {
    return String(stream.read(stream.readableLength) ?? String.empty);
  }

  private static waitForListenerAsync(emitter: EventEmitter, event: string): Promise<void> {
    return new Promise<void>(resolve => {
      const added = (name: string | symbol): void => {
        if (name !== event)
          return;
        emitter.off("newListener", added);
        resolve();
      };
      emitter.on("newListener", added);
    });
  }
}
