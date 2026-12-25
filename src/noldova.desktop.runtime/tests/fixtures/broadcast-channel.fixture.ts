/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";

export class BroadcastChannelFixture implements Disposable {
  private readonly channel: BroadcastChannel;
  private readonly first: Promise<unknown>;

  public readonly name: string;

  public constructor(name: string) {
    this.name = `${name}-${process.pid}`;
    this.channel = new BroadcastChannel(this.name);
    this.first = once(this.channel, "message");
  }

  public async messageAsync(): Promise<void> {
    await this.first;
  }

  public send(message: string): void {
    this.channel.postMessage(message);
  }

  public [Symbol.dispose](): void {
    this.channel.close();
  }
}
