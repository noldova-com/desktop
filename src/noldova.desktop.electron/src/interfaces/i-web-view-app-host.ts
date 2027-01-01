/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IWebViewAppHost {
  readonly programs: readonly string[];
  readName(address: string): string;
  readPathAsync(address: string): Promise<string>;
  isOwn(scheme: string): boolean;
  openAsync(address: string): Promise<void>;
}
