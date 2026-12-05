/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type ChildProcessByStdio, spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import type { Readable } from "node:stream";
import { fileURLToPath } from "node:url";

import "@noldova/context.core";
import { DataDirectory, DiscoveryPublisher, Endpoint, OwnershipLock, RuntimeDiscovery } from "@noldova/desktop.runtime";

import { FolderProtectorFixture } from "./folder-protector.fixture.js";
import { RuntimeServerFixture } from "./runtime-server.fixture.js";

export class HungRuntimeFixture implements AsyncDisposable {
  private readonly child: ChildProcessByStdio<null, Readable, null>;

  public readonly processId: number;
  public readonly childId: number;

  private constructor(child: ChildProcessByStdio<null, Readable, null>, processId: number, childId: number) {
    this.child = child;
    this.processId = processId;
    this.childId = childId;
  }

  public get isGone(): boolean {
    return !HungRuntimeFixture.isRunning(this.processId) && !HungRuntimeFixture.isRunning(this.childId);
  }

  public get isRunning(): boolean {
    return HungRuntimeFixture.isRunning(this.processId) && HungRuntimeFixture.isRunning(this.childId);
  }

  public static async startAsync(root: string): Promise<HungRuntimeFixture> {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), root], { stdio: ["ignore", "pipe", "inherit"], windowsHide: true });
    child.stdout.setEncoding("utf8");
    const report = await Promise.race([once(child.stdout, "data").then(t => String(t[0])), once(child, "exit").then(t => `exited with ${String(t[0])}`)]);
    const [processId, childId] = report.trim().split(" ").map(t => Number(t));
    if (Object.isUndefined(processId) || Object.isUndefined(childId) || !Number.isInteger(processId) || !Number.isInteger(childId))
      throw new Error(`The hung runtime did not start: ${report}`);
    return new HungRuntimeFixture(child, processId, childId);
  }

  public static async runAsync(root: string): Promise<void> {
    const lock = OwnershipLock.acquire(new DataDirectory(root));
    const held = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000);"], { stdio: "ignore", windowsHide: true });
    const server = createServer(() => undefined).listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    const port = Object.isNull(address) || Object.isString(address) ? 0 : address.port;
    const identity = RuntimeServerFixture.IDENTITY;
    await new DiscoveryPublisher(lock, new FolderProtectorFixture()).publishAsync(new RuntimeDiscovery(
      String(Endpoint.tcp(port)), RuntimeServerFixture.TOKEN, process.pid, process.execPath, identity.productVersion, identity.protocolVersion, identity.fingerprint));
    process.stdout.write(`${String(process.pid)} ${String(held.pid)}\n`);
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    for (const processId of [this.childId, this.processId].filter(t => HungRuntimeFixture.isRunning(t)))
      process.kill(processId, "SIGKILL");
    if (Object.isNull(this.child.exitCode) && Object.isNull(this.child.signalCode))
      await once(this.child, "exit");
  }

  private static isRunning(processId: number): boolean {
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
  void HungRuntimeFixture.runAsync(process.argv[2] ?? String.empty);
