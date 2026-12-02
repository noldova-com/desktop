/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Socket } from "node:net";

import "@noldova/context.core";

import type { IRuntimePeerCheck } from "../../src/interfaces/i-runtime-peer-check.js";

export class AnsweringPeerCheckFixture implements IRuntimePeerCheck {
  private readonly isRuntime: boolean;

  public constructor(isRuntime: boolean) {
    this.isRuntime = isRuntime;
  }

  public accept(_socket: Socket): void {
    return;
  }

  public isRuntimeAsync(_socket: Socket): Promise<boolean> {
    return Promise.resolve(this.isRuntime);
  }
}
