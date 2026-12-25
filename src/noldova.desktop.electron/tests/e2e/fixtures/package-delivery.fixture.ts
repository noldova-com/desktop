/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ServerResponse } from "node:http";

export class PackageDeliveryFixture {
  private readonly contents: Buffer;
  private response: ServerResponse | null = null;
  private sent: number = 0;

  public constructor(contents: Buffer) {
    this.contents = contents;
  }

  public get isAsked(): boolean {
    return !Object.isNull(this.response);
  }

  public begin(response: ServerResponse): void {
    this.response = response;
    this.sent = 0;
    response.writeHead(200, { "Content-Length": this.contents.length });
    response.flushHeaders();
  }

  public send(count: number): void {
    this.response?.write(this.take(count));
  }

  public finish(): void {
    this.response?.end(this.take(this.contents.length));
  }

  private take(count: number): Buffer {
    const part = this.contents.subarray(this.sent, this.sent + count);
    this.sent += part.length;
    return part;
  }
}
