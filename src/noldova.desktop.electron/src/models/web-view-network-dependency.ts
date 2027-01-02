/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { WebViewLocalGrant } from "./web-view-local-grant.js";

export class WebViewNetworkDependency extends WebViewLocalGrant {
  private readonly peers: Set<string>;

  public readonly page: WebViewLocalGrant;

  public constructor(page: WebViewLocalGrant, origin: string, approval: symbol) {
    const peers = new Set<string>();
    super(origin, peers, true, approval);
    this.peers = peers;
    this.page = page;
  }

  public noteAddresses(addresses: readonly string[]): void {
    if (this.peers.size === 0)
      for (const address of addresses)
        this.peers.add(address);
  }
}
