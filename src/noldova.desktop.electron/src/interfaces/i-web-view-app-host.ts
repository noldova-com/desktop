/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IWebViewAppHost {
  readName(address: string): string;
  isOwn(scheme: string): boolean;
  openAsync(address: string): Promise<void>;
}
