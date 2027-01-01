/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type ChildProcess, spawn } from "node:child_process";
import { EventEmitter, once } from "node:events";
import { existsSync, readFileSync, watch } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { PassThrough } from "node:stream";
import { mock } from "node:test";
import { pathToFileURL } from "node:url";

import "@noldova/context.core";
import type { JsonValue } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { Handshake, type QualifiedName, Request, Response, WireDecoder } from "@noldova/desktop.protocol";

import { ClientSettings } from "../../../src/models/client-settings.js";
import { ConnectionRefusedException } from "../../../src/exceptions/connection-refused.exception.js";
import { DataDirectory } from "../../../src/services/data-directory/data-directory.js";
import { DiscoveryReader } from "../../../src/services/discovery/discovery.reader.js";
import { Endpoint } from "../../../src/models/endpoint.js";
import { EndpointUnavailableException } from "../../../src/exceptions/endpoint-unavailable.exception.js";
import { RuntimeBuild } from "../../../src/models/runtime-build.js";
import { RuntimeClient } from "../../../src/services/client/runtime-client.js";
import type { RuntimeDiscovery } from "../../../src/models/runtime-discovery.js";
import type { IRuntimePeerCheck } from "../../../src/interfaces/i-runtime-peer-check.js";
import { HeldTerminalMethods } from "../../../src/models/held-terminal-methods.js";
import { HeldTerminalName } from "../../../src/models/held-terminal-name.js";
import { HeldTerminalStarted } from "../../../src/models/held-terminal-started.js";
import { HeldTerminalStart } from "../../../src/models/held-terminal-start.js";
import { RequestContext } from "../../../src/models/request-context.js";
import { TerminalHostOptions } from "../../../src/models/terminal-host-options.js";
import { TerminalHost } from "../../../src/services/terminal-host/terminal-host.js";
import { TerminalHostEntry } from "../../../src/services/terminal-host/terminal-host-entry.js";
import { TerminalHostServer } from "../../../src/services/terminal-host/terminal-host-server.js";
import { AnsweringPeerCheckFixture } from "../../fixtures/answering-peer-check.fixture.js";
import { ClientListenerFixture } from "../../fixtures/client-listener.fixture.js";
import { CoverageEnvironmentFixture } from "../../fixtures/coverage-environment.fixture.js";
import { HeldTerminalEnderFixture } from "../../fixtures/held-terminal-ender.fixture.js";
import { MockedTimersFixture } from "../../fixtures/mocked-timers.fixture.js";
import { ProcessSupervisorFixture } from "../../fixtures/process-supervisor.fixture.js";
import { ProgramFixture } from "../../fixtures/program.fixture.js";
import { SocketFolderFixture } from "../../fixtures/socket-folder.fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";

@TestClass
export class TerminalHostTests {
  private static readonly ANY_RUNTIME: IRuntimePeerCheck = new AnsweringPeerCheckFixture(true);
  private static readonly END_LIMIT: number = 12_000;
  private static readonly START_LIMIT: number = 20_000;
  private static readonly REQUEST_CLIENT: string = `
    let input = "";
    process.stdin.setEncoding("utf8").on("data", t => input += t).on("end", () => {
      const [address, handshake, request] = JSON.parse(input);
      const socket = require("node:net").connect(address);
      let text = "";
      socket.setEncoding("utf8");
      socket.on("connect", () => socket.write(handshake));
      socket.on("data", chunk => {
        process.stdout.write(chunk);
        if (text === "")
          socket.write(request);
        text += chunk;
        if (text.split("\\n").length > 2)
          socket.end();
      });
      socket.on("error", () => undefined);
    });`;
  private static readonly OUTLIVE: string = `
    process.on("SIGHUP", () => undefined);
    require("node:fs").writeFileSync("program.txt", "launched=" + process.ppid + " " + process.pid + "; started=" + process.pid + ".");
    setInterval(() => process.uptime() > 60 && process.exit(), 1000);`;
  private static readonly LAUNCHER: string = `
    require("node:fs").writeFileSync("shell.txt", "started=" + process.pid + ".");
    require("node:child_process").spawn(process.execPath, ["outlive.cjs"], { stdio: "inherit" });
    setInterval(() => process.uptime() > 60 && process.exit(), 1000);`;
  private static readonly FAKE_LIBRARY: string = [
    "exports.spawn = () => {",
    "  let ended = () => undefined;",
    "  const none = { dispose: () => undefined };",
    "  return { pid: 5, onData: () => none, onExit: t => { ended = t; return none; }, write() {}, resize() {}, pause() {}, resume() {}, kill() { ended({ exitCode: 0 }); } };",
    "};"
  ].join("\n");
  private static readonly USAGE: string = "Usage: terminal-host-entry --data-dir <absolute path> [--idle-grace <milliseconds>] [--instance <id>]";

  @TestMethod
  public async publishesItsEndpointServesTheRuntimeAndStopsOnceIdle(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-th-");
    const dataDirectory = await TerminalHostTests.createDataDirectoryAsync(folder.path);
    using timers = new MockedTimersFixture();
    const host = await TerminalHost.startAsync(new TerminalHostOptions(dataDirectory, 50), process.platform, TerminalHostTests.ANY_RUNTIME, new TextOutputFixture());
    const discovery = await DiscoveryReader.readFileAsync(dataDirectory.terminalHostFile);
    const listener = new ClientListenerFixture();

    const client = await RuntimeClient.connectAsync(Endpoint.parse(discovery?.endpoint ?? String.empty), discovery?.token ?? String.empty, RuntimeBuild.identity, "runtime",
      listener, new ClientSettings());
    const isIdleWhileConnected = host.isIdle;
    client.close();
    await timers.tickUntilAsync(host.waitForStopAsync(), 50);

    Assert.areEqual(process.pid, discovery?.processId);
    Assert.areEqual(process.execPath, discovery?.executablePath);
    Assert.areEqual(RuntimeBuild.identity.fingerprint, discovery?.build);
    Assert.isFalse(isIdleWhileConnected);
    Assert.isFalse(host.isIdle);
    Assert.isFalse(existsSync(dataDirectory.terminalHostFile));
    Assert.areEqual(dataDirectory.terminalHostFile, host.discoveryFile);
  }

  @TestMethod
  public async refusesASecondOwnerEvenWhenTheHostUsesAnAutomaticPort(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-th-");
    const directory = await TerminalHostTests.createDataDirectoryAsync(folder.path);
    const options = new TerminalHostOptions(directory, 60_000, undefined, "0123456789abcdef");
    const start = (): Promise<TerminalHost> => TerminalHost.startAsync(options, "win32", TerminalHostTests.ANY_RUNTIME, new TextOutputFixture());
    const first = await start();
    try {
      const copy = path.join(options.copiesFolder, "notes", "0123456789abcdef");
      await mkdir(copy, { recursive: true });
      await Assert.throwsAsync(async () => {
        const second = await start();
        second.requestStop();
        await second.waitForStopAsync();
      }, EndpointUnavailableException);
      Assert.isTrue(existsSync(first.discoveryFile));
      Assert.isTrue(existsSync(copy));
    }
    finally {
      first.requestStop();
      await first.waitForStopAsync();
    }
    const replacement = await start();
    replacement.requestStop();
    await replacement.waitForStopAsync();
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
    const unlistened = await TerminalHostTests.createDataDirectoryAsync(path.join(folder.path, "unlistened"));
    const otherPlatform = process.platform === "win32" ? "linux" : "win32";
    const dataDirectory = await TerminalHostTests.createDataDirectoryAsync(folder.path);
    await mkdir(dataDirectory.terminalHostFile);
    await mkdir(dataDirectory.terminalHostSocket);

    await Assert.throwsAsync(() => TerminalHost.startAsync(new TerminalHostOptions(dataDirectory), "linux", TerminalHostTests.ANY_RUNTIME, new TextOutputFixture()), Error);
    Assert.isTrue(existsSync(dataDirectory.terminalHostSocket));
    const listening = mock.method(TerminalHostServer.prototype, "listenSocketAsync", () => Promise.reject(new Error("no socket")));
    try {
      const failure = await Assert.throwsAsync(() => TerminalHost.startAsync(new TerminalHostOptions(unlistened), "linux", TerminalHostTests.ANY_RUNTIME, new TextOutputFixture()), Error);
      Assert.areEqual("no socket", failure.message);
    }
    finally {
      listening.mock.restore();
    }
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
  public async writesNothingMoreToAStandardErrorAfterAFailedWrite(): Promise<void> {
    const error = new PassThrough({ encoding: "utf8" });

    await TerminalHostEntry.runAsync([], process.platform, process.env, new EventEmitter(), error, TerminalHostTests.ANY_RUNTIME);

    error.emit("error", Object.assign(new Error("write EPIPE"), { code: "EPIPE" }));
    TerminalHostTests.read(error);
    error.write("Later.");
    Assert.areEqual(String.empty, TerminalHostTests.read(error));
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
  public async stopsOnASignalThatComesWhileItStillStartsAndRemovesItsListenersAfterAFailedStart(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-th-");
    const dataDirectory = await TerminalHostTests.createDataDirectoryAsync(folder.path);
    const signals = new EventEmitter();
    const run = (root: string): Promise<number> => TerminalHostEntry.runAsync(["--data-dir", root, "--idle-grace", "60000"], process.platform, process.env, signals,
      new PassThrough(), TerminalHostTests.ANY_RUNTIME);

    const running = run(dataDirectory.root);
    const isHeard = signals.emit("SIGTERM");
    const code = await running;
    const failed = await run(path.join(folder.path, "missing"));

    Assert.isTrue(isHeard);
    Assert.areEqual(0, code);
    Assert.isFalse(existsSync(dataDirectory.terminalHostFile));
    Assert.areEqual(1, failed);
    Assert.areEqual(0, signals.listenerCount("SIGTERM"));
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
    const child = spawn(process.execPath, [TerminalHostEntry.entryPath, "--data-dir", dataDirectory.root, "--idle-grace", "60000"], {
      env: environment,
      stdio: ["ignore", "ignore", "pipe"],
      windowsHide: true
    });
    const closed = once(child, "close");
    const reported = TerminalHostTests.waitForOutputAsync(child.stderr.setEncoding("utf8"), "is not from the same person's runtime of this app, so it was refused.");
    void reported.catch(() => undefined);
    try {
      const discovery = await TerminalHostTests.waitForDiscoveryAsync(dataDirectory, child);
      const refused = await Assert.throwsAsync(() => RuntimeClient.connectAsync(Endpoint.parse(discovery.endpoint), discovery.token, RuntimeBuild.identity, "runtime",
        new ClientListenerFixture(), new ClientSettings()), ConnectionRefusedException);
      await reported;
      await TerminalHostTests.requestInNodeModeAsync(discovery, environment, HeldTerminalMethods.end, null);
      const [code] = await closed;

      Assert.areEqual("Only the runtime of the same person and app may connect to the terminal host.", refused.message);
      Assert.areEqual(0, code);
      Assert.isFalse(existsSync(dataDirectory.terminalHostFile));
    }
    finally {
      if (Object.isNull(child.exitCode))
        child.kill();
    }
  }

  @TestMethod
  public async leavesWhatLiesInItsFolderAndStaysUpWhileItHoldsATerminal(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-th-");
    const dataDirectory = await TerminalHostTests.createDataDirectoryAsync(folder.path);
    const left = ["libraries", "copies", "0123456789abcdef"].map(t => path.join(dataDirectory.terminalHostFolder, t, "notes", "mine.txt"));
    for (const file of left) {
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, "mine");
    }
    const library = path.join(folder.path, "pty");
    await mkdir(path.join(library, "lib"), { recursive: true });
    await writeFile(path.join(library, "package.json"), JSON.stringify({ name: "fake-pty", main: "lib/index.js" }));
    await writeFile(path.join(library, "lib", "index.js"), TerminalHostTests.FAKE_LIBRARY);

    using timers = new MockedTimersFixture();
    const host = await TerminalHost.startAsync(new TerminalHostOptions(dataDirectory, 50), process.platform, TerminalHostTests.ANY_RUNTIME, new TextOutputFixture(),
      RuntimeBuild.identity, HeldTerminalEnderFixture.create());
    const name = new HeldTerminalName("notes", "shell-1");
    const start = new HeldTerminalStart(name, pathToFileURL(path.join(library, "lib", "index.js")).href, "/bin/sh", [], null, 80, 24, folder.path, {}, false);
    const { processId } = HeldTerminalStarted.fromJson(await TerminalHostTests.callAsync(host, HeldTerminalMethods.start, start.toJson()));
    const isIdleWhileHeld = host.isIdle;
    await TerminalHostTests.callAsync(host, HeldTerminalMethods.forget, name.toJson());
    await timers.tickUntilAsync(host.waitForStopAsync(), 50);

    Assert.areEqual("mine,mine,mine", (await Promise.all(left.map(t => readFile(t, "utf8")))).join(","));
    Assert.areEqual(5, processId);
    Assert.isFalse(isIdleWhileHeld);
  }

  @TestMethod
  public async leavesTheLibraryCopiesOfAHostThatStillAnswersWhenASecondOneIsRefused(): Promise<void> {
    if (process.platform === "win32")
      return;
    await using folder = await SocketFolderFixture.createAsync("nol-th-");
    const dataDirectory = await TerminalHostTests.createDataDirectoryAsync(folder.path);
    const copy = path.join(dataDirectory.terminalHostFolder, "copies", "notes", "0123456789abcdef");
    const start = (): Promise<TerminalHost> => TerminalHost.startAsync(new TerminalHostOptions(dataDirectory, 60_000), process.platform, TerminalHostTests.ANY_RUNTIME,
      new TextOutputFixture());
    const host = await start();
    try {
      await mkdir(copy, { recursive: true });
      await rm(dataDirectory.terminalHostFile);

      await Assert.throwsAsync(start, EndpointUnavailableException);

      Assert.isTrue(existsSync(copy));
      Assert.isTrue(existsSync(dataDirectory.terminalHostSocket));
    }
    finally {
      host.requestStop();
      await host.waitForStopAsync();
    }
  }

  @TestMethod
  public async stopsWaitingForAHostThatEndsOrStaysSilentBeforeItPublishesOrWhoseFolderCannotBeWatched(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-th-");
    const dataDirectory = await TerminalHostTests.createDataDirectoryAsync(folder.path);
    const run = (script: string): ChildProcess => spawn(process.execPath, ["-e", script], { stdio: "ignore", windowsHide: true });
    const ending = run("process.exitCode = 3;");
    const silent = run("setTimeout(() => undefined, 60_000);");
    const closed = once(silent, "close");
    try {
      const ended = await Assert.throwsAsync(() => TerminalHostTests.waitForDiscoveryAsync(dataDirectory, ending), Error);
      const unwatched = await Assert.throwsAsync(() => TerminalHostTests.waitForDiscoveryAsync(new DataDirectory(path.join(folder.path, "missing")), silent, 50), Error);
      const late = await Assert.throwsAsync(() => TerminalHostTests.waitForDiscoveryAsync(dataDirectory, silent, 200), Error);

      Assert.areEqual("The terminal host ended with 3 before it published its discovery file.", ended.message);
      Assert.areEqual("The terminal host published no discovery file within 200 ms.", late.message);
      Assert.isTrue(unwatched.message.startsWith("ENOENT"), unwatched.message);
    }
    finally {
      silent.kill("SIGKILL");
      await closed;
    }
  }

  @TestMethod
  public async leavesNoShellAndNoProgramRunningWhenItsOwnProcessIsAskedToEnd(): Promise<void> {
    await using folder = await SocketFolderFixture.createAsync("nol-th-");
    const dataDirectory = await TerminalHostTests.createDataDirectoryAsync(folder.path);
    await writeFile(path.join(folder.path, "outlive.cjs"), TerminalHostTests.OUTLIVE);
    await writeFile(path.join(folder.path, "launcher.cjs"), TerminalHostTests.LAUNCHER);
    const environment = CoverageEnvironmentFixture.forChild(process.env);
    const child = spawn(process.execPath, [TerminalHostEntry.entryPath, "--data-dir", dataDirectory.root, "--idle-grace", "60000"], {
      env: environment,
      stdio: ["ignore", "ignore", "pipe"],
      windowsHide: true
    });
    const closed = once(child, "close");
    let log = String.empty;
    child.stderr.setEncoding("utf8").on("data", (t: string) => {
      log += t;
    });
    const read = (name: string): string => {
      const file = path.join(folder.path, name);
      return existsSync(file) ? readFileSync(file, "utf8") : String.empty;
    };
    try {
      const discovery = await TerminalHostTests.waitForDiscoveryAsync(dataDirectory, child);
      const shellEnvironment = Object.fromEntries(["PATH", "SystemRoot"].map(t => [t, process.env[t] ?? String.empty]));
      await TerminalHostTests.requestInNodeModeAsync(discovery, environment, HeldTerminalMethods.start, new HeldTerminalStart(new HeldTerminalName("notes", "shell-1"),
        import.meta.resolve("node-pty"), process.execPath, ["launcher.cjs"], null, 80, 24, folder.path, shellEnvironment, false).toJson());
      await ProcessSupervisorFixture.waitForAsync(() => /started=\d+\./u.test(read("program.txt")), () => log, 10_000);
      const [shell, program] = ProgramFixture.readLaunched(read("program.txt"));

      child.kill("SIGTERM");
      Assert.isTrue(await ProgramFixture.waitForEndAsync(Number(child.pid), TerminalHostTests.END_LIMIT), `The terminal host still runs. ${log}`);
      const [code] = await closed;

      Assert.areEqual(process.platform === "win32" ? null : 0, code, log);
      Assert.isTrue(await ProgramFixture.waitForEndAsync(shell, TerminalHostTests.END_LIMIT), `The shell still runs. ${log}`);
      Assert.isTrue(await ProgramFixture.waitForEndAsync(program, TerminalHostTests.END_LIMIT), `The program outlived its terminal. ${log}`);
      Assert.areEqual(process.platform === "win32", existsSync(dataDirectory.terminalHostFile));
    }
    finally {
      child.kill("SIGKILL");
      await closed;
      await ProgramFixture.endLaunchedAsync(`${read("shell.txt")} ${read("program.txt")}`);
    }
  }

  private static async callAsync(host: TerminalHost, method: QualifiedName, payload: JsonValue): Promise<JsonValue> {
    const handler = host.methods.find(method);
    if (Object.isUndefined(handler))
      throw new Error(`${method.text} is not registered.`);
    return handler.handleAsync(new RequestContext("runtime", payload, new AbortController().signal, 1));
  }

  private static async createDataDirectoryAsync(folder: string): Promise<DataDirectory> {
    const dataDirectory = new DataDirectory(path.join(folder, "data"));
    await mkdir(dataDirectory.discoveryFolder, { recursive: true });
    await mkdir(dataDirectory.logsFolder, { recursive: true });
    return dataDirectory;
  }

  private static waitForOutputAsync(stream: NodeJS.ReadableStream, text: string): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      let output = String.empty;
      stream.on("data", (chunk: string) => {
        output += chunk;
        if (output.includes(text))
          resolve();
      });
      stream.once("end", () => reject(new Error(`The terminal host ended without writing "${text}": ${output}`)));
    });
  }

  private static async requestInNodeModeAsync(discovery: RuntimeDiscovery, environment: Record<string, string | undefined>, method: QualifiedName,
    payload: JsonValue): Promise<void> {
    const endpoint = Endpoint.parse(discovery.endpoint);
    const address = Object.isNull(endpoint.path) ? { port: endpoint.port, host: "127.0.0.1" } : { path: endpoint.path };
    const handshake = `${new Handshake("runtime:0", RuntimeBuild.identity, discovery.token, "runtime").toText()}\n`;
    const request = `${new Request("runtime:1", method, payload).toText()}\n`;
    const client = spawn(process.execPath, ["-e", TerminalHostTests.REQUEST_CLIENT], {
      env: { ...environment, ELECTRON_RUN_AS_NODE: "1" },
      stdio: ["pipe", "pipe", "ignore"],
      windowsHide: true
    });
    client.stdin.end(JSON.stringify([address, handshake, request]));
    let text = String.empty;
    client.stdout.setEncoding("utf8").on("data", (t: string) => {
      text += t;
    });
    await once(client, "close");
    const answer = new WireDecoder().decode(text.split("\n")[0] ?? String.empty);

    Assert.isTrue(answer instanceof Response && !answer.hasFailed, `the node-mode client is admitted: ${text}`);
  }

  private static async waitForDiscoveryAsync(dataDirectory: DataDirectory, child: ChildProcess, limitMilliseconds: number = TerminalHostTests.START_LIMIT): Promise<RuntimeDiscovery> {
    const { promise, resolve, reject } = Promise.withResolvers<RuntimeDiscovery>();
    const exited = (code: number | null): void => reject(new Error(`The terminal host ended with ${code} before it published its discovery file.`));
    const check = (): void => void DiscoveryReader.readFileAsync(dataDirectory.terminalHostFile).then(t => {
      if (!Object.isNull(t) && t.processId === child.pid)
        resolve(t);
    }, () => undefined);
    const watcher = watch(dataDirectory.discoveryFolder, check).once("error", reject);
    const deadline = setTimeout(() => reject(new Error(`The terminal host published no discovery file within ${limitMilliseconds} ms.`)), limitMilliseconds);
    child.once("exit", exited);
    if (!Object.isNull(child.exitCode) || !Object.isNull(child.signalCode))
      exited(child.exitCode);
    check();
    try {
      return await promise;
    }
    finally {
      clearTimeout(deadline);
      child.off("exit", exited);
      watcher.close();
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
