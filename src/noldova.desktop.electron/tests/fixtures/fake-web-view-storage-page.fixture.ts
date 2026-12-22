/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { IWebViewStoragePage } from "../../src/interfaces/i-web-view-storage-page.js";

export class FakeWebViewStoragePage implements IWebViewStoragePage {
  public readonly id: number;
  public readonly calls: string[];
  public hold: Promise<void> = Promise.resolve();

  public constructor(id: number, calls: string[]) {
    this.id = id;
    this.calls = calls;
  }

  public async loadURL(url: string, baseURL: string): Promise<void> {
    this.calls.push(`${this.id} load ${url} ${baseURL}`);
    await this.hold;
  }

  public sendCommand(method: string): Promise<unknown> {
    this.calls.push(`${this.id} send ${method}`);
    return Promise.resolve({});
  }

  public close(): void {
    this.calls.push(`${this.id} close`);
  }
}
