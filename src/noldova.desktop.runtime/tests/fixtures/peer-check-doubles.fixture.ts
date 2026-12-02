/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Socket } from "node:net";

import "@noldova/context.core";

import type { IMainProcessCheck } from "../../src/interfaces/i-main-process-check.js";
import type { IPeerUserApi } from "../../src/interfaces/i-peer-user-api.js";

export class PeerUserFixture implements IPeerUserApi {
  private readonly isSame: boolean;
  private readonly calls: string[];

  public constructor(isSame: boolean, calls: string[] = []) {
    this.isSame = isSame;
    this.calls = calls;
  }

  public isSameUserAsync(_socket: Socket): Promise<boolean> {
    this.calls.push("user");
    return Promise.resolve(this.isSame);
  }
}

export class MainProcessCheckFixture implements IMainProcessCheck {
  protected readonly calls: string[];
  private readonly isRuntime: boolean;

  public constructor(isRuntime: boolean, calls: string[] = []) {
    this.isRuntime = isRuntime;
    this.calls = calls;
  }

  public isMainProcessAsync(_socket: Socket): Promise<boolean> {
    this.calls.push("program");
    return Promise.resolve(this.isRuntime);
  }

  public isSameSender(_socket: Socket): boolean {
    return true;
  }
}

export class AcceptingMainProcessCheckFixture extends MainProcessCheckFixture {
  public accept(_socket: Socket): void {
    this.calls.push("accept");
  }
}
