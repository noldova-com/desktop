/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IWebViewNavigateOptions {
  readonly isOpening?: boolean;
  readonly countsAsPress?: boolean;
  readonly keepsAsking?: boolean;
  readonly opensLocal?: boolean;
  readonly pageOrigin?: string | null;
  readonly form?: string;
  readonly isTyped?: boolean;
  readonly linkPress?: string;
}
