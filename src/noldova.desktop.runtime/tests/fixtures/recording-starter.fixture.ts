/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";
import { open } from "node:fs/promises";

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";
import { type DataDirectory, type IProcessStarter, LaunchStartFailedException, OwnershipLock } from "@noldova/desktop.runtime";

import { TestStepFixture } from "./test-step.fixture.js";
import { WaitFixture } from "./wait.fixture.js";

export class RecordingStarterFixture implements IProcessStarter {
  private static readonly CHECK_INTERVAL: number = 100;

  private readonly dataDirectory: DataDirectory;
  private readonly children: ChildProcess[] = [];
  private readonly steps: TestStepFixture = new TestStepFixture();

  public readonly launches: (readonly string[])[] = [];

  public constructor(dataDirectory: DataDirectory) {
    this.dataDirectory = dataDirectory;
  }

  private static hasExited(child: ChildProcess): boolean {
    return !Object.isNull(child.exitCode) || !Object.isNull(child.signalCode);
  }

  public async startAsync(executable: string, launchArguments: readonly string[], environment: NodeJS.ProcessEnv, errorFile: string): Promise<number> {
    this.launches.push(launchArguments);
    const errors = await open(errorFile, "a");
    try {
      const child = spawn(executable, [...launchArguments], { detached: true, stdio: ["ignore", "ignore", errors.fd], windowsHide: true, env: environment });
      try {
        await once(child, "spawn");
      }
      catch (error) {
        throw new LaunchStartFailedException(executable, new ExceptionOptions(error));
      }
      this.children.push(child);
      await this.steps.runAsync("starting the runtime", () => this.untilSettledAsync(child));
      return Number(child.pid);
    }
    finally {
      await errors.close();
    }
  }

  public async stopAsync(limitMilliseconds: number): Promise<readonly number[]> {
    const running: number[] = [];
    for (const child of this.children) {
      if (RecordingStarterFixture.hasExited(child))
        continue;
      const limit = AbortSignal.timeout(limitMilliseconds);
      const exited = once(child, "exit", { signal: limit });
      child.kill();
      try {
        await exited;
      }
      catch (error) {
        if (!limit.aborted)
          throw error;
        running.push(Number(child.pid));
      }
    }
    return running;
  }

  private async untilSettledAsync(child: ChildProcess): Promise<void> {
    await WaitFixture.untilAsync(() => RecordingStarterFixture.hasExited(child) || OwnershipLock.isOwned(this.dataDirectory), Number.POSITIVE_INFINITY, RecordingStarterFixture.CHECK_INTERVAL);
  }
}
