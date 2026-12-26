/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IDeveloperToolsMessage {
  readonly id: number;
  readonly method: string;
  readonly params: readonly unknown[];
  readonly sessionId?: string;
}
