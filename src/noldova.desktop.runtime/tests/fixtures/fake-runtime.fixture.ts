/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";

import { BuildIdentity } from "@noldova/desktop.protocol";
import {
  ClientSettings,
  DataDirectory,
  DiscoveryPublisher,
  LaunchSettings,
  OwnershipLock,
  RuntimeDiscovery,
  RuntimeEntry
} from "@noldova/desktop.runtime";

import { FolderProtectorFixture } from "./folder-protector.fixture.js";
import { LocalEndpointFixture } from "./local-endpoint.fixture.js";
import { RuntimeServerFixture } from "./runtime-server.fixture.js";
import { SocketFolderFixture } from "./socket-folder.fixture.js";

export class FakeRuntimeFixture implements AsyncDisposable {
  public static readonly NEWER: BuildIdentity = new BuildIdentity("2.0.0", BuildIdentity.supportedProtocolVersion, "newer-build");

  private readonly folder: SocketFolderFixture;
  private lock: OwnershipLock;

  public readonly server: RuntimeServerFixture;
  public readonly dataDirectory: DataDirectory;

  private constructor(folder: SocketFolderFixture, dataDirectory: DataDirectory, lock: OwnershipLock, server: RuntimeServerFixture) {
    this.folder = folder;
    this.dataDirectory = dataDirectory;
    this.lock = lock;
    this.server = server;
  }

  public static async startAsync(token: string = RuntimeServerFixture.TOKEN, endpoint?: string, processId: number = process.pid): Promise<FakeRuntimeFixture> {
    const fake = await FakeRuntimeFixture.ownAsync();
    await fake.publishAsync(token, endpoint, processId);
    return fake;
  }

  public static async ownAsync(): Promise<FakeRuntimeFixture> {
    const folder = await SocketFolderFixture.createAsync("nol-fake-");
    const dataDirectory = new DataDirectory(path.join(folder.path, "data"));
    const lock = OwnershipLock.acquire(dataDirectory);
    return new FakeRuntimeFixture(folder, dataDirectory, lock, new RuntimeServerFixture());
  }

  public async publishAsync(token: string = RuntimeServerFixture.TOKEN, endpoint?: string, processId: number = process.pid): Promise<void> {
    const identity = RuntimeServerFixture.IDENTITY;
    this.server.endpoint ??= await LocalEndpointFixture.listenAsync(this.server.server, this.dataDirectory.runtimeSocket);
    const discovery = new RuntimeDiscovery(
      endpoint ?? String(this.server.endpoint),
      token,
      processId,
      process.execPath,
      identity.productVersion,
      identity.protocolVersion,
      identity.fingerprint);
    await new DiscoveryPublisher(this.lock, new FolderProtectorFixture()).publishAsync(discovery);
  }

  public createSettings(launchTimeout: number = 5_000, launchLimit: number = launchTimeout, stopTimeout: number = launchTimeout, platform: string = process.platform): LaunchSettings {
    return new LaunchSettings(
      this.dataDirectory,
      process.execPath,
      RuntimeEntry.entryPath,
      {},
      platform,
      30_000,
      launchTimeout,
      new ClientSettings(1_000, 2_000, 500),
      launchLimit,
      stopTimeout);
  }

  public release(): void {
    this.lock.release();
  }

  public async ownAgainAsync(): Promise<void> {
    this.lock = OwnershipLock.acquire(this.dataDirectory);
    await this.publishAsync();
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    await this.server[Symbol.asyncDispose]();
    this.lock.release();
    await this.folder[Symbol.asyncDispose]();
  }
}
