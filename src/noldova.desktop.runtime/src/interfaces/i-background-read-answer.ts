/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { SQLOutputValue } from "node:sqlite";

export interface IBackgroundReadAnswer {
  readonly rows: Record<string, SQLOutputValue>[];
  readonly failure: Error | null;
  readonly details: Readonly<Record<string, unknown>>;
}
