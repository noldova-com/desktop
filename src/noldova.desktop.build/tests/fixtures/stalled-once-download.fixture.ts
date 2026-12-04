/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

export class StalledOnceDownloadFixture {
  private readonly tarball: Buffer;
  private count: number = 0;

  public constructor(tarball: Buffer) {
    this.tarball = tarball;
  }

  public get attempts(): number {
    return this.count;
  }

  public fetchAsync(_input: Parameters<typeof fetch>[0], init?: RequestInit): Promise<Response> {
    this.count++;
    if (this.count > 1)
      return Promise.resolve(new Response(new Uint8Array(this.tarball), { status: 200 }));
    const signal = init?.signal ?? null;
    const stream = new ReadableStream<Uint8Array>({
      start: controller => {
        if (!Object.isNull(signal))
          signal.addEventListener("abort", () => controller.error(signal.reason), { once: true });
      }
    });
    return Promise.resolve(new Response(stream, { status: 200 }));
  }
}
