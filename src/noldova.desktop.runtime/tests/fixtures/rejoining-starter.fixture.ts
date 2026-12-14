/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IProcessStarter } from "@noldova/desktop.runtime";

import type { FakeRuntimeFixture } from "./fake-runtime.fixture.js";

export class RejoiningStarterFixture implements IProcessStarter {
  private readonly runtime: FakeRuntimeFixture;
  public starts: number = 0;

  public constructor(runtime: FakeRuntimeFixture) {
    this.runtime = runtime;
  }

  public async startAsync(): Promise<number> {
    this.starts++;
    await this.runtime.ownAgainAsync();
    return process.pid;
  }
}
