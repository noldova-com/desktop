/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */


import type { Socket } from "node:net";

import "@noldova/context.core";

import type { IMainProcessCheck } from "../../interfaces/i-main-process-check.js";
import type { IPeerUserApi } from "../../interfaces/i-peer-user-api.js";
import { Resources } from "../../resources.js";
import { LinuxProgramIdentity } from "../endpoint/linux-program-identity.js";
import { MainProcessCheck } from "../endpoint/main-process-check.js";
import { PosixPeerProcessApi } from "../process/posix-peer-process-api.js";
import { WindowsPeerProcessApi } from "../process/windows-peer-process-api.js";

export class RuntimePeerCheck {
  private readonly users: IPeerUserApi;
  private readonly program: IMainProcessCheck;

  public constructor(users: IPeerUserApi, program: IMainProcessCheck) {
    this.users = users;
    this.program = program;
  }

  public static create(platform: string = process.platform, program: string = process.execPath, environment: NodeJS.ProcessEnv = process.env): RuntimePeerCheck {
    const peers = platform === Resources.windowsPlatform ? WindowsPeerProcessApi.create() : PosixPeerProcessApi.create(platform);
    const identity = new LinuxProgramIdentity(program);
    if (platform === Resources.linuxPlatform && !Object.isUndefined(environment[Resources.appImageVariable]))
      identity.prepare();
    return new RuntimePeerCheck(peers, new MainProcessCheck(peers, platform, program, identity, true));
  }

  public accept(socket: Socket): void {
    this.program.accept?.(socket);
  }

  public async isRuntimeAsync(socket: Socket): Promise<boolean> {
    return await this.users.isSameUserAsync(socket) && await this.program.isMainProcessAsync(socket);
  }
}
