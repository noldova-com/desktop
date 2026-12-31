/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Socket } from "node:net";

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";

import { PeerAccountException } from "../../exceptions/peer-account.exception.js";
import type { IPeerAccountCheck } from "../../interfaces/i-peer-account-check.js";
import { Resources } from "../../resources.js";
import { PosixPeerProcessApi } from "../process/posix-peer-process-api.js";

export class PeerAccountCheck implements IPeerAccountCheck {
  private readonly peers: Pick<PosixPeerProcessApi, "isSameUser"> | null;

  public constructor(peers: Pick<PosixPeerProcessApi, "isSameUser"> | null) {
    this.peers = peers;
  }

  public static create(platform: string = process.platform): PeerAccountCheck {
    return new PeerAccountCheck(platform === Resources.windowsPlatform ? null : PosixPeerProcessApi.create(platform));
  }

  public static require(accounts: IPeerAccountCheck, socket: Socket): void {
    const answer: unknown = accounts.isSameAccount(socket);
    if (answer !== true)
      throw new PeerAccountException(Resources.peerAccountOther);
  }

  public isSameAccount(socket: Socket): boolean {
    try {
      return Object.isNull(this.peers) || this.peers.isSameUser(socket);
    }
    catch (error) {
      throw new PeerAccountException(Resources.formatPeerAccountNotRead(String(error)), new ExceptionOptions(error));
    }
  }
}
