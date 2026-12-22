/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IWebViewStoragePage {
  readonly id: number;

  loadURL(url: string, baseURL: string): Promise<void>;
  sendCommand(method: string, params: object): Promise<unknown>;
  close(): void;
}
