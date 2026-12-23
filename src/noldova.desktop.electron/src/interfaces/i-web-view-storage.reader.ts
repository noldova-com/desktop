/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IWebViewStorageReader {
  readonly contentsId: number | null;

  readCookieHostsAsync(): Promise<readonly string[]>;
  openAsync(origin: string): Promise<void>;
  sendAsync(method: string, params: object): Promise<unknown>;
  close(): void;
}
