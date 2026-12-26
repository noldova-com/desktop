/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IDeveloperToolsFont {
  readonly family: string;
  readonly weight: string;
  readonly style: string;
  readonly bytes: Uint8Array<ArrayBuffer>;
}
