/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class WindowPage {
  private readonly controller: AbortController = new AbortController();
  private readonly requests: Map<unknown, AbortController> = new Map();

  public readonly id: string | null;
  public readonly serial: number;

  public constructor(id: string | null, serial: number) {
    this.id = id;
    this.serial = serial;
  }

  public get signal(): AbortSignal {
    return this.controller.signal;
  }

  public startRequest(id: unknown): AbortSignal {
    if (!Number.isSafeInteger(id))
      return this.signal;
    const request = new AbortController();
    this.requests.set(id, request);
    return AbortSignal.any([this.signal, request.signal]);
  }

  public cancelRequest(id: unknown): void {
    this.requests.get(id)?.abort();
  }

  public endRequest(id: unknown): void {
    this.requests.delete(id);
  }

  public end(): void {
    this.controller.abort();
  }
}
