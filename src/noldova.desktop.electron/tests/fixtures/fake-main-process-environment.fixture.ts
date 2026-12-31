/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { lstat, readdir, readlink, realpath } from "node:fs/promises";
import path from "node:path";
import { Writable } from "node:stream";

import "@noldova/context.core";
import type { WebViewDeclaration } from "@noldova/desktop.protocol";
import { ProcessPresence } from "@noldova/desktop.runtime";
import type { IDiskFiles, IMainProcessEnvironment, IMainProcessFiles } from "@noldova/desktop.electron";

import { DetachedStart } from "./detached-start.fixture.js";
import { DiskFilesFixture } from "./disk-files.fixture.js";
import { FakeProfileFolderHost } from "./fake-profile-folder-host.fixture.js";
import { FakeProgramHost } from "./fake-program-host.fixture.js";
import { RelaunchCall } from "./relaunch-call.fixture.js";

export class FakeMainProcessEnvironment implements IMainProcessEnvironment {
  private written: string = String.empty;

  public readonly argv: readonly string[];
  public readonly env: NodeJS.ProcessEnv;
  public readonly platform: string;
  public systemVersion: string = "10.0.26100";
  public execPath: string = "/electron/electron";
  public readonly homeFolder: string;
  public temporaryFolder: string = path.resolve("work", "temporary");
  public resourcesFolder: string = path.resolve("work", "resources");
  public accountHomeFolder: string = path.resolve("work", "account");
  public readonly workingDirectory: string = path.resolve("work");
  public isDefaultApp: boolean = false;
  public isTerminal: boolean = false;
  public readonly errorOutput: Writable = new Writable({
    write: (chunk: Buffer, _encoding, callback): void => {
      this.written += chunk.toString();
      callback();
    }
  });
  public readonly started: (readonly string[])[] = [];
  public readonly relaunched: RelaunchCall[] = [];
  public readonly startedApart: DetachedStart[] = [];
  public readonly ended: number[] = [];
  public readonly probed: number[] = [];
  public processId: number = 1000;
  public closeFolder: (folder: string, platform: string) => boolean = () => true;
  public webViews: ReadonlyMap<string, WebViewDeclaration> = new Map();
  public webViewsFailure: Error | null = null;
  public readonly programs: FakeProgramHost = new FakeProgramHost();
  public files: IMainProcessFiles = { lstat, readlink, realpath, rename: (from: string) => Promise.reject(new Error(`EPERM: ${from}`)), readdir };
  public diskFiles: IDiskFiles = new DiskFilesFixture();
  public readonly profiles: FakeProfileFolderHost = new FakeProfileFolderHost();
  public readonly presence: ProcessPresence = ProcessPresence.create(process.platform);
  public readonly exceptionListeners: ((error: unknown) => void)[] = [];
  public readonly rejectionListeners: ((reason: unknown) => void)[] = [];
  public endFailure: Error | null = null;
  public startFailure: Error | null = null;
  public relaunchFailure: Error | null = null;
  public elevation: boolean | Error = false;
  public elevationReads: number = 0;
  public partitioned: boolean | Error = false;
  public localAddressModule: string | null = null;
  public agents: boolean = true;

  public constructor(platform: string, argv: readonly string[] = [], env: NodeJS.ProcessEnv = {}, homeFolder: string = "/home/person") {
    this.platform = platform;
    this.argv = argv;
    this.env = env;
    this.homeFolder = homeFolder;
  }

  public get errors(): string {
    return this.written;
  }

  public startDetached(executablePath: string, args: readonly string[], onFailure: (error: Error) => void): void {
    this.started.push([executablePath, ...args]);
    if (!Object.isNull(this.startFailure))
      onFailure(this.startFailure);
  }

  public startDetachedAsync(executablePath: string, args: readonly string[], environment: NodeJS.ProcessEnv, workingDirectory: string): Promise<void> {
    this.relaunched.push(new RelaunchCall([executablePath, ...args], environment, workingDirectory));
    return Object.isNull(this.relaunchFailure) ? Promise.resolve() : Promise.reject(this.relaunchFailure);
  }

  public startApartAsync(executablePath: string, args: readonly string[], environment: NodeJS.ProcessEnv): Promise<void> {
    this.startedApart.push(new DetachedStart([executablePath, ...args], environment));
    return Object.isNull(this.relaunchFailure) ? Promise.resolve() : Promise.reject(this.relaunchFailure);
  }

  public endProcess(processId: number): void {
    if (!Object.isNull(this.endFailure))
      throw this.endFailure;
    this.ended.push(processId);
  }

  public probeProcess(processId: number): void {
    this.probed.push(processId);
  }

  public onUncaughtException(listener: (error: unknown) => void): void {
    this.exceptionListeners.push(listener);
  }

  public onUnhandledRejection(listener: (reason: unknown) => void): void {
    this.rejectionListeners.push(listener);
  }

  public readAccountHomeFolder(): string {
    return this.accountHomeFolder;
  }

  public isElevated(): boolean {
    this.elevationReads++;
    if (this.elevation instanceof Error)
      throw this.elevation;
    return this.elevation;
  }

  public areWebConnectionsPartitioned(): boolean {
    if (this.partitioned instanceof Error)
      throw this.partitioned;
    return this.partitioned;
  }

  public hasAgents(): boolean {
    return this.agents;
  }

  public readLocalAddressModule(): string | null {
    return this.localAddressModule;
  }

  public readWebViewsAsync(): Promise<ReadonlyMap<string, WebViewDeclaration>> {
    return Object.isNull(this.webViewsFailure) ? Promise.resolve(this.webViews) : Promise.reject(this.webViewsFailure);
  }
}
