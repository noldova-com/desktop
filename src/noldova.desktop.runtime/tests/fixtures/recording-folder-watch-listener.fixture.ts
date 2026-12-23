/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IMacFolderWatchListener } from "../../src/interfaces/i-mac-folder-watch-listener.js";
import { WaitFixture } from "./wait.fixture.js";

export class RecordingFolderWatchListenerFixture implements IMacFolderWatchListener {
  private static readonly LIMIT: number = 20_000;

  public readonly names: (string | null)[] = [];
  public started: number = 0;
  public failed: number = 0;

  public get calls(): number {
    return this.started + this.failed + this.names.length;
  }

  public onStarted(): void {
    this.started += 1;
  }

  public onChanged(names: readonly (string | null)[]): void {
    this.names.push(...names);
  }

  public onFailed(): void {
    this.failed += 1;
  }

  public waitForStartAsync(): Promise<boolean> {
    return WaitFixture.untilAsync(() => this.started > 0, RecordingFolderWatchListenerFixture.LIMIT);
  }

  public waitForFailureAsync(): Promise<boolean> {
    return WaitFixture.untilAsync(() => this.failed > 0, RecordingFolderWatchListenerFixture.LIMIT);
  }

  public waitForNameAsync(name: string | null): Promise<boolean> {
    return WaitFixture.untilAsync(() => this.names.includes(name), RecordingFolderWatchListenerFixture.LIMIT);
  }
}
