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
import { DataDirectory, DiscoveryPublisher, Endpoint, Migration, ModuleDatabase, OwnershipLock, RuntimeDiscovery } from "@noldova/desktop.runtime";

import { FolderProtectorFixture } from "./folder-protector.fixture.js";
import { RuntimeServerFixture } from "./runtime-server.fixture.js";

export class HungRuntimeFixture implements AsyncDisposable {
  private static readonly LOADED: string = "loaded";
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

  public static readonly NOTES: Migration = new Migration("create-notes", ["CREATE TABLE notes (id INTEGER PRIMARY KEY) STRICT"]);

  private readonly child: ChildProcessByStdio<Writable, Readable, null>;
  private held: number = 0;

  public readonly processId: number;

  private constructor(child: ChildProcessByStdio<Writable, Readable, null>) {
    this.child = child;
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

  public get exitCode(): number | null {
    return this.child.exitCode;
  }

  public static async startAsync(root: string): Promise<HungRuntimeFixture> {
    const hung = await HungRuntimeFixture.loadAsync(root);
    await hung.publishAsync();
    return hung;
  }

  public static async loadAsync(root: string): Promise<HungRuntimeFixture> {
    const hold = path.join(path.dirname(root), "hold-flushes.cjs");
    await writeFile(hold, HungRuntimeFixture.HOLD_FLUSHES);
    const child = spawn(process.execPath, ["--require", hold, fileURLToPath(import.meta.url), root], { stdio: ["pipe", "pipe", "inherit"], windowsHide: true });
    child.stdout.setEncoding("utf8");
    const report = await HungRuntimeFixture.readAsync(child);
    if (report !== HungRuntimeFixture.LOADED)
      throw new Error(`The hung runtime did not load: ${report}`);
    return new HungRuntimeFixture(child);
  }

  public static run(root: string): void {
    process.stdin.once("data", () => void HungRuntimeFixture.publishOwnAsync(root));
    process.stdout.write(`${HungRuntimeFixture.LOADED}\n`);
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
  }

  private static async publishOwnAsync(root: string): Promise<void> {
    const lock = OwnershipLock.acquire(new DataDirectory(root));
    const held = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000);"], { stdio: "ignore", windowsHide: true });
    const server = createServer(() => undefined).listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    const port = Object.isNull(address) || Object.isString(address) ? 0 : address.port;
    const identity = RuntimeServerFixture.IDENTITY;
    await new DiscoveryPublisher(lock, new FolderProtectorFixture()).publishAsync(new RuntimeDiscovery(
      String(Endpoint.tcp(port)), RuntimeServerFixture.TOKEN, process.pid, process.execPath, identity.productVersion, identity.protocolVersion, identity.fingerprint));
    process.stdin.once("data", () => void HungRuntimeFixture.saveOwnAsync(root, () => lock.release()));
    process.stdin.once("end", () => {
      held.kill("SIGKILL");
      server.close();
      lock.release();
      process.exit(0);
    });
    process.stdout.write(`${String(held.pid)}\n`);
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

  private static isRunning(processId: number): boolean {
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
}

if (import.meta.main)
  HungRuntimeFixture.run(process.argv[2] ?? String.empty);
