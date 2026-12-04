/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class SignalledOnceDownloadFixture {
  private count: number = 0;

  public get attempts(): number {
    return this.count;
  }

  public fetchAsync(input: Parameters<typeof fetch>[0], init?: RequestInit): Promise<Response> {
    this.count++;
    return fetch(input, this.count > 1 ? { ...init, signal: null } : init);
  }
}
