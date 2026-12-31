/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type ChildProcessByStdio, spawn } from "node:child_process";
import { once } from "node:events";
import { writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import path from "node:path";
import type { Readable, Writable } from "node:stream";
import { fileURLToPath } from "node:url";

import "@noldova/context.core";
import { RuntimeHandover } from "@noldova/desktop.protocol";
import {
  CapabilityToken, DataDirectory, DataFolder, DiscoveryPublisher, Endpoint, MethodRegistry, Migration, ModuleDatabase, ProcessPresence, RuntimeDiscovery,
  RuntimeServer, ServerSettings
} from "@noldova/desktop.runtime";

import { HeldOwnershipRecord } from "../../src/services/ownership/held-ownership-record.js";
import { OwnershipLock } from "../../src/services/ownership/ownership-lock.js";
import { OwnershipPlace } from "../../src/services/ownership/ownership-place.js";
import { OwnershipRecorder } from "../../src/services/ownership/ownership-recorder.js";
import { FolderProtectorFixture } from "./folder-protector.fixture.js";
import { RuntimeServerFixture } from "./runtime-server.fixture.js";
import { SocketFolderFixture } from "./socket-folder.fixture.js";
import { TextOutputFixture } from "./text-output.fixture.js";

export class HungRuntimeFixture implements AsyncDisposable {
  public static readonly NOTES: Migration = new Migration("create-notes", ["CREATE TABLE notes (id INTEGER PRIMARY KEY) STRICT"]);

  private static readonly LOADED: string = "loaded";
  private static readonly FAILED: string = "failed";
  private static readonly SILENT: string = "silent";
  private static readonly LET_GO: string = "let go";
  private static readonly KEPT: string = "kept";
  private static readonly HOLDING: string = "holding";
  private static readonly HOLD_FLUSHES: string = [
    "const fs = require('node:fs');",
    "const { isMainThread } = require('node:worker_threads');",
    "if (!isMainThread)",
    "  fs.fdatasyncSync = () => {",
    `    fs.writeSync(1, '${HungRuntimeFixture.HOLDING}\\n');`,
    "    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0);",
    "  };"
  ].join("\n");

  private readonly child: ChildProcessByStdio<Writable, Readable, null>;
  private readonly sockets: SocketFolderFixture;
  private held: number = 0;

  public readonly processId: number;

  private constructor(child: ChildProcessByStdio<Writable, Readable, null>, sockets: SocketFolderFixture) {
    this.child = child;
    this.sockets = sockets;
    this.processId = child.pid ?? 0;
  }

  public get childId(): number {
    return this.held;
  }

  public get isGone(): boolean {
    return !HungRuntimeFixture.isRunning(this.processId) && !HungRuntimeFixture.isRunning(this.held);
  }

  public get isRunning(): boolean {
    return HungRuntimeFixture.isRunning(this.processId) && HungRuntimeFixture.isRunning(this.held);
  }

  public get socketFolder(): string {
    return this.sockets.path;
  }

  public get exitCode(): number | null {
    return this.child.exitCode;
  }

  public static async startAsync(root: string, isSilent: boolean = false): Promise<HungRuntimeFixture> {
    const hung = await HungRuntimeFixture.loadAsync(root, isSilent);
    try {
      await hung.publishAsync();
      return hung;
    }
    catch (error) {
      await hung[Symbol.asyncDispose]();
      throw error;
    }
  }

  public static async loadAsync(root: string, isSilent: boolean = false): Promise<HungRuntimeFixture> {
    const hold = path.join(path.dirname(root), "hold-flushes.cjs");
    await writeFile(hold, HungRuntimeFixture.HOLD_FLUSHES);
    const sockets = await SocketFolderFixture.createAsync("hung-");
    const child = spawn(process.execPath, ["--require", hold, fileURLToPath(import.meta.url), root, sockets.path, ...isSilent ? [HungRuntimeFixture.SILENT] : []],
      { env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" }, stdio: ["pipe", "pipe", "inherit"], windowsHide: true });
    child.stdout.setEncoding("utf8");
    const hung = new HungRuntimeFixture(child, sockets);
    const report = await HungRuntimeFixture.readAsync(child).catch(String);
    if (report === HungRuntimeFixture.LOADED)
      return hung;
    await hung[Symbol.asyncDispose]();
    throw new Error(`The hung runtime did not load: ${report}`);
  }

  public static run(root: string, sockets: string, mode: string | undefined): void {
    process.stdin.once("data", () => void HungRuntimeFixture.publishOwnAsync(root, sockets, mode === HungRuntimeFixture.SILENT));
    process.stdout.write(`${HungRuntimeFixture.LOADED}\n`);
  }

  public static isRunning(processId: number): boolean {
    if (processId <= 0)
      return false;
    try {
      process.kill(processId, 0);
      return true;
    }
    catch {
      return false;
    }
  }

  public async publishAsync(): Promise<void> {
    const report = HungRuntimeFixture.readAsync(this.child);
    this.child.stdin.write("\n");
    const held = Number(await report);
    if (!Number.isInteger(held) || held <= 0)
      throw new Error(`The hung runtime did not start: ${await report}`);
    this.held = held;
  }

  public async closeOnAHeldFlushAsync(): Promise<void> {
    const report = HungRuntimeFixture.readAsync(this.child);
    this.child.stdin.write("\n");
    if (await report !== HungRuntimeFixture.HOLDING)
      throw new Error(`The hung runtime did not reach its flush: ${await report}`);
    this.child.stdin.write("\n");
  }

  public letGoAsync(): Promise<void> {
    return this.orderAsync(HungRuntimeFixture.LET_GO);
  }

  public failToLetGoAsync(): Promise<void> {
    return this.orderAsync(HungRuntimeFixture.KEPT);
  }

  public async giveUpAsync(): Promise<void> {
    const exited = once(this.child, "exit");
    this.child.stdin.end();
    await exited;
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    for (const processId of [this.held, this.processId].filter(t => HungRuntimeFixture.isRunning(t)))
      process.kill(processId, "SIGKILL");
    if (Object.isNull(this.child.exitCode) && Object.isNull(this.child.signalCode))
      await once(this.child, "exit");
    await this.sockets[Symbol.asyncDispose]();
  }

  private async orderAsync(order: string): Promise<void> {
    const report = HungRuntimeFixture.readAsync(this.child);
    this.child.stdin.write(order);
    if (await report !== order)
      throw new Error(`The hung runtime answered "${order}" with: ${await report}`);
  }

  private static async publishOwnAsync(root: string, sockets: string, isSilent: boolean): Promise<void> {
    await DataFolder.closeAsync(root, process.platform);
    const lock = OwnershipLock.acquire(new DataDirectory(root));
    const recorder = new OwnershipRecorder(lock, await OwnershipPlace.readAsync(lock.dataDirectory), process.platform);
    await recorder.recordAsync(ProcessPresence.create(process.platform), true);
    const held = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000);"], { stdio: "ignore", windowsHide: true });
    try {
      await HungRuntimeFixture.publishEndpointAsync(lock, sockets, isSilent);
    }
    catch (error) {
      held.kill("SIGKILL");
      lock.release();
      process.stdout.write(`${HungRuntimeFixture.FAILED} ${String(held.pid)}: ${String(error)}`, () => process.exit(1));
      return;
    }
    process.stdin.once("data", data => void ([HungRuntimeFixture.LET_GO, HungRuntimeFixture.KEPT].includes(String(data))
      ? HungRuntimeFixture.letOwnGoAsync(recorder, String(data))
      : HungRuntimeFixture.saveOwnAsync(root, () => lock.release())));
    process.stdin.once("end", () => {
      held.kill("SIGKILL");
      void recorder.releaseAsync().then(() => process.exit(0), () => process.exit(0));
    });
    process.stdout.write(`${String(held.pid)}\n`);
  }

  private static async letOwnGoAsync(recorder: OwnershipRecorder, order: string): Promise<void> {
    if (order === HungRuntimeFixture.KEPT)
      HeldOwnershipRecord.prototype.emptyAsync = () => Promise.reject(new Error("EIO: not emptied"));
    process.stdout.write(await recorder.releaseAsync().then(() => HungRuntimeFixture.LET_GO, () => HungRuntimeFixture.KEPT));
  }

  private static async publishEndpointAsync(lock: OwnershipLock, sockets: string, isSilent: boolean): Promise<void> {
    const endpoint = isSilent ? await HungRuntimeFixture.listenSilentlyAsync() : await HungRuntimeFixture.listenAsync(sockets);
    const identity = RuntimeServerFixture.IDENTITY;
    await new DiscoveryPublisher(lock, new FolderProtectorFixture()).publishAsync(new RuntimeDiscovery(
      String(endpoint), `${RuntimeServerFixture.TOKEN}-${String(process.pid)}`, process.pid, process.execPath, identity.productVersion, identity.protocolVersion, identity.fingerprint));
  }

  private static async listenSilentlyAsync(): Promise<Endpoint> {
    const server = createServer(() => undefined).listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    return Endpoint.tcp(Object.isNull(address) || Object.isString(address) ? 0 : address.port);
  }

  private static listenAsync(sockets: string): Promise<Endpoint> {
    const identity = RuntimeServerFixture.IDENTITY;
    const server = new RuntimeServer(identity, new CapabilityToken(`${RuntimeServerFixture.TOKEN}-${String(process.pid)}`), new RuntimeHandover(identity, process.execPath),
      new MethodRegistry(), new ServerSettings(), () => undefined, new TextOutputFixture());
    return process.platform === "win32" ? server.listenTcpAsync() : server.listenSocketAsync(path.join(sockets, "runtime.sock"));
  }

  private static async saveOwnAsync(root: string, release: () => void): Promise<void> {
    const database = await ModuleDatabase.openAsync(new DataDirectory(root), "notes", [HungRuntimeFixture.NOTES]);
    process.stdin.once("data", () => {
      database.close();
      release();
      process.exit(0);
    });
    database.backgroundSaves.start();
    database.run("INSERT INTO notes (id) VALUES (1)");
    void database.backgroundSaves.savedAsync();
  }

  private static readAsync(child: ChildProcessByStdio<Writable, Readable, null>): Promise<string> {
    return Promise.race([
      once(child.stdout, "data").then(t => String(t[0]).trim()),
      once(child, "exit").then(t => `exited with ${String(t[0])}`)
    ]);
  }
}

if (import.meta.main)
  HungRuntimeFixture.run(process.argv[2] ?? String.empty, process.argv[3] ?? String.empty, process.argv[4]);
